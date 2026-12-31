import { parseOptAmountMinor } from "../_shared/optgateway.ts";

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
const ALLOWED_METHODS = new Set(["illicocash", "mobile_money", "card", "pepele"]);

function allowedOrigins(): string[] {
  return (Deno.env.get("KS_ALLOWED_ORIGINS") ?? "http://localhost:3000,http://localhost:5173")
    .split(",").map((item) => item.trim()).filter(Boolean);
}
function reply(body: unknown, status = 200, origin?: string | null): Response {
  const headers: Record<string, string> = { ...JSON_HEADERS, vary: "Origin" };
  if (origin && allowedOrigins().includes(origin)) {
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-headers"] = "authorization, apikey, content-type, x-client-info";
    headers["access-control-allow-methods"] = "POST, OPTIONS";
  }
  return new Response(JSON.stringify(body), { status, headers });
}
function validUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
function defaultKeyFromMap(name: string): string | null {
  const raw = Deno.env.get(name);
  if (!raw) return null;
  try {
    const value = (JSON.parse(raw) as Record<string, unknown>).default;
    return typeof value === "string" && value.trim() ? value : null;
  } catch { return null; }
}
function supabaseConfig() {
  const url = Deno.env.get("SUPABASE_URL");
  const publishable = defaultKeyFromMap("SUPABASE_PUBLISHABLE_KEYS") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? null;
  const secret = defaultKeyFromMap("SUPABASE_SECRET_KEYS");
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const service = secret ?? legacy ?? null;
  if (!url || !publishable || !service) return null;
  const headers: Record<string, string> = { apikey: service, "content-type": "application/json" };
  if (!secret && legacy) headers.authorization = `Bearer ${legacy}`;
  return { url, publishable, serviceHeaders: headers };
}
async function readJson(response: Response): Promise<any> {
  try { return await response.json(); } catch { return null; }
}

function amountDecimal(minor: number): string {
  return `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, "0")}`;
}
function paymentMethods(): string[] | null {
  const raw = Deno.env.get("OPTGATEWAY_METHODS");
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || !parsed.length || !parsed.every((item) =>
      typeof item === "string" && ALLOWED_METHODS.has(item)
    )) return null;
    return [...new Set(parsed)];
  } catch { return null; }
}
function validReturnUrl(value: string | undefined): value is string {
  if (!value) return false;
  try { return new URL(value).protocol === "https:"; } catch { return false; }
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin");
  if (request.method === "OPTIONS") {
    if (origin && !allowedOrigins().includes(origin)) return new Response(null, { status: 403 });
    const headers: Record<string, string> = {
      "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
      "access-control-allow-methods": "POST, OPTIONS",
      vary: "Origin",
    };
    if (origin) headers["access-control-allow-origin"] = origin;
    return new Response(null, { status: 204, headers });
  }
  if (request.method !== "POST") return reply({ error: "method_not_allowed" }, 405, origin);
  if (origin && !allowedOrigins().includes(origin)) return reply({ error: "origin_not_allowed" }, 403, origin);

  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return reply({ error: "unauthorized" }, 401, origin);

  const keys = supabaseConfig();
  if (!keys) return reply({ error: "server_configuration_error" }, 503, origin);

  const optKey = Deno.env.get("OPTGATEWAY_KEY") ?? "";
  const webhookSecret = Deno.env.get("OPTGATEWAY_WEBHOOK_SECRET") ?? "";
  const methods = paymentMethods();
  const returnUrl = Deno.env.get("KS_SAAS_RETURN_URL");
  const cancelUrl = Deno.env.get("KS_SAAS_CANCEL_URL");
  const feesPaidBy = Deno.env.get("OPTGATEWAY_FEES_PAID_BY");
  const webhookConfigured = Deno.env.get("OPTGATEWAY_WEBHOOK_CONFIGURED") === "true";
  if (!optKey.startsWith("sk_test_") || !webhookSecret.startsWith("whsec_") ||
      !methods || !validReturnUrl(returnUrl) || feesPaidBy !== "customer" || !webhookConfigured) {
    return reply({ error: "opt_gateway_test_configuration_incomplete" }, 503, origin);
  }
  const returnOrigin = new URL(returnUrl).origin;
  if (!allowedOrigins().includes(returnOrigin)) {
    return reply({ error: "return_origin_not_allowlisted" }, 503, origin);
  }
  if (cancelUrl) {
    if (!validReturnUrl(cancelUrl) || new URL(cancelUrl).origin !== returnOrigin) {
      return reply({ error: "invalid_return_configuration" }, 503, origin);
    }
  }

  let intentId: string | null = null;
  const quarantineIntent = async (failureCode: string) => {
    if (!intentId) return;
    try {
      await fetch(`${keys.url}/rest/v1/rpc/ks3_mark_checkout_intent_review`, {
        method: "POST",
        headers: keys.serviceHeaders,
        body: JSON.stringify({ p_intent_id: intentId, p_failure_code: failureCode }),
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      // The partial unique index still prevents another checkout if quarantine RPC is unreachable.
    }
  };

  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 4096) return reply({ error: "request_too_large" }, 413, origin);
    const body = JSON.parse(raw);
    const schoolId = body?.school_id;
    const requestId = body?.request_id;
    const period = body?.billing_period_months;
    if (!validUuid(schoolId) || !validUuid(requestId) || ![3, 6, 12].includes(period)) {
      return reply({ error: "invalid_request" }, 400, origin);
    }

    const userResponse = await fetch(`${keys.url}/auth/v1/user`, {
      headers: { apikey: keys.publishable, authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!userResponse.ok) return reply({ error: "unauthorized" }, 401, origin);
    const user = await readJson(userResponse);
    if (!validUuid(user?.id)) return reply({ error: "unauthorized" }, 401, origin);

    const intentResponse = await fetch(`${keys.url}/rest/v1/rpc/ks3_create_checkout_intent`, {
      method: "POST",
      headers: keys.serviceHeaders,
      body: JSON.stringify({
        p_user_id: user.id,
        p_school_id: schoolId,
        p_billing_period_months: period,
        p_request_id: requestId,
      }),
      signal: AbortSignal.timeout(8000),
    });
    const intent = await readJson(intentResponse);
    if (!intentResponse.ok || !intent?.intent_id || !intent?.reference || !Number.isSafeInteger(intent?.amount_minor)) {
      return reply({ error: "checkout_intent_rejected" }, 403, origin);
    }
    intentId = intent.intent_id as string;
    if (intent.status === "checkout_created" && typeof intent.checkout_url === "string") {
      return reply({
        checkout_url: intent.checkout_url,
        reference: intent.reference,
        amount_minor: intent.amount_minor,
        currency: intent.currency,
        plan_code: intent.plan_code ?? null,
        billing_period_months: intent.billing_period_months,
        reused: true,
      }, 200, origin);
    }
    if (intent.status !== "created") return reply({ error: "checkout_not_payable" }, 409, origin);

    const amount = amountDecimal(intent.amount_minor);
    const providerResponse = await fetch("https://pay.optgateway.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        authorization: `Bearer ${optKey}`,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        amount,
        currency: intent.currency,
        reference: intent.reference,
        description: `Abonnement KING SCHOOL ${intent.plan_code ?? "école"} · ${intent.billing_period_months} mois`,
        methods,
        return_url: returnUrl,
        ...(cancelUrl ? { cancel_url: cancelUrl } : {}),
        expires_in_minutes: 60,
        metadata: {
          checkout_intent_id: intent.intent_id,
          school_id: schoolId,
          plan_id: intent.plan_id,
          billing_period_months: intent.billing_period_months,
        },
      }),
      signal: AbortSignal.timeout(15000),
    });
    const session = await readJson(providerResponse);
    if (!providerResponse.ok) {
      await quarantineIntent("provider_rejected");
      const providerCode = typeof session?.error?.code === "string" ? session.error.code.slice(0, 60) : "gateway_error";
      return reply({ error: "opt_gateway_checkout_failed", provider_code: providerCode }, 502, origin);
    }

    let sessionUrl: URL;
    try {
      sessionUrl = new URL(session?.url);
    } catch {
      // A successful provider request with an unreadable/missing session URL is
      // ambiguous: the provider may already have created a payable session.
      // Quarantine the intent to prevent an automatic second checkout.
      await quarantineIntent("invalid_gateway_response");
      return reply({ error: "invalid_gateway_response" }, 502, origin);
    }
    if (sessionUrl.origin !== "https://pay.optgateway.com" ||
        !sessionUrl.pathname.startsWith("/pay/") ||
        typeof session?.id !== "string" ||
        session?.reference !== intent.reference ||
        session?.currency !== intent.currency ||
        session?.status !== "open") {
      await quarantineIntent("invalid_gateway_response");
      return reply({ error: "invalid_gateway_response" }, 502, origin);
    }

    const providerAmountMinor = parseOptAmountMinor(session?.amount);
    if (providerAmountMinor === null || providerAmountMinor !== intent.amount_minor) {
      await quarantineIntent("gateway_amount_mismatch");
      return reply({ error: "gateway_amount_mismatch" }, 502, origin);
    }

    const attachResponse = await fetch(`${keys.url}/rest/v1/rpc/ks3_attach_opt_checkout_session`, {
      method: "POST",
      headers: keys.serviceHeaders,
      body: JSON.stringify({
        p_intent_id: intent.intent_id,
        p_provider_session_id: session.id,
        p_checkout_url: session.url,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!attachResponse.ok) {
      await quarantineIntent("checkout_session_persist_failed");
      return reply({ error: "checkout_session_persist_failed" }, 503, origin);
    }

    return reply({
      checkout_url: session.url,
      reference: intent.reference,
      amount_minor: intent.amount_minor,
      currency: intent.currency,
      plan_code: intent.plan_code,
      plan_name: intent.plan_name,
      active_student_count: intent.active_student_count,
      billing_period_months: intent.billing_period_months,
      fees_paid_by: "customer",
      reused: false,
    }, 200, origin);
  } catch {
    await quarantineIntent("provider_request_uncertain");
    return reply({ error: "checkout_unavailable" }, 503, origin);
  }
});
