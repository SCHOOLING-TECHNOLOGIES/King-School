const jsonHeaders = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

function origins(): string[] {
  return (Deno.env.get("KS_ALLOWED_ORIGINS") ?? "http://localhost:3000,http://localhost:5173")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function reply(body: unknown, status = 200, origin?: string | null): Response {
  const headers: Record<string, string> = { ...jsonHeaders, vary: "Origin" };
  if (origin && origins().includes(origin)) {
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

function defaultKeyFromMap(variableName: string): string | null {
  const raw = Deno.env.get(variableName);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const key = parsed.default;
    return typeof key === "string" && key.trim().length > 0 ? key : null;
  } catch {
    return null;
  }
}

function getSupabaseKeys() {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey =
    defaultKeyFromMap("SUPABASE_PUBLISHABLE_KEYS") ??
    Deno.env.get("SUPABASE_ANON_KEY") ??
    null;

  const secretKey = defaultKeyFromMap("SUPABASE_SECRET_KEYS");
  const legacyServiceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const serviceKey = secretKey ?? legacyServiceRoleKey ?? null;

  if (!supabaseUrl || !publishableKey || !serviceKey) return null;

  const serviceHeaders: Record<string, string> = { apikey: serviceKey };
  if (!secretKey && legacyServiceRoleKey) {
    serviceHeaders.authorization = `Bearer ${legacyServiceRoleKey}`;
  }

  return { supabaseUrl, publishableKey, serviceHeaders };
}

function checkoutConfigurationReady(): boolean {
  const key = Deno.env.get("OPTGATEWAY_KEY") ?? "";
  const webhookSecret = Deno.env.get("OPTGATEWAY_WEBHOOK_SECRET") ?? "";
  const returnUrl = Deno.env.get("KS_SAAS_RETURN_URL") ?? "";
  const cancelUrl = Deno.env.get("KS_SAAS_CANCEL_URL") ?? "";
  const methodsRaw = Deno.env.get("OPTGATEWAY_METHODS") ?? "";
  const feesPaidByCustomer = Deno.env.get("OPTGATEWAY_FEES_PAID_BY") === "customer";
  const webhookConfigured = Deno.env.get("OPTGATEWAY_WEBHOOK_CONFIGURED") === "true";

  let methods: unknown = null;
  try { methods = JSON.parse(methodsRaw); } catch { return false; }
  const allowed = new Set(["illicocash", "mobile_money", "card", "pepele"]);
  const methodsValid = Array.isArray(methods) && methods.length > 0 &&
    methods.every((value) => typeof value === "string" && allowed.has(value));

  let returnOrigin: string | null = null;
  try {
    const parsed = new URL(returnUrl);
    if (parsed.protocol === "https:") returnOrigin = parsed.origin;
  } catch { /* invalid */ }
  const browserOriginReady = returnOrigin !== null && origins().includes(returnOrigin);

  let cancelUrlValid = true;
  if (cancelUrl) {
    try {
      const parsed = new URL(cancelUrl);
      cancelUrlValid = parsed.protocol === "https:" && parsed.origin === returnOrigin;
    } catch { cancelUrlValid = false; }
  }

  return key.startsWith("sk_test_") &&
    webhookSecret.startsWith("whsec_") &&
    methodsValid &&
    browserOriginReady &&
    cancelUrlValid &&
    feesPaidByCustomer &&
    webhookConfigured;
}

async function readJson(response: Response): Promise<unknown | null> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin");

  if (request.method === "OPTIONS") {
    if (origin && !origins().includes(origin)) return new Response(null, { status: 403 });
    const headers: Record<string, string> = {
      "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
      "access-control-allow-methods": "POST, OPTIONS",
      vary: "Origin",
    };
    if (origin) headers["access-control-allow-origin"] = origin;
    return new Response(null, { status: 204, headers });
  }

  if (request.method !== "POST") return reply({ error: "method_not_allowed" }, 405, origin);
  if (origin && !origins().includes(origin)) return reply({ error: "origin_not_allowed" }, 403, origin);

  const authorization = request.headers.get("authorization");
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return reply({ error: "unauthorized" }, 401, origin);

  const supabaseKeys = getSupabaseKeys();
  if (!supabaseKeys) return reply({ error: "server_configuration_error" }, 500, origin);
  const { supabaseUrl, publishableKey, serviceHeaders } = supabaseKeys;

  try {
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > 2048) {
      return reply({ error: "request_too_large" }, 413, origin);
    }

    const body = JSON.parse(rawBody);
    const schoolId = body?.school_id;
    const billingPeriodMonths = body?.billing_period_months;

    if (!validUuid(schoolId) || ![3, 6, 12].includes(billingPeriodMonths)) {
      return reply({ error: "invalid_request" }, 400, origin);
    }

    const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: publishableKey, authorization: `Bearer ${token}` },
    });
    if (!userResponse.ok) return reply({ error: "unauthorized" }, 401, origin);
    const user = await readJson(userResponse) as { id?: unknown } | null;
    if (!validUuid(user?.id)) return reply({ error: "unauthorized" }, 401, origin);

    const profileUrl = new URL(`${supabaseUrl}/rest/v1/profiles`);
    profileUrl.searchParams.set("select", "actif");
    profileUrl.searchParams.set("id", `eq.${user.id}`);
    profileUrl.searchParams.set("limit", "1");
    const profileResponse = await fetch(profileUrl, { headers: serviceHeaders });
    if (!profileResponse.ok) return reply({ error: "account_check_failed" }, 503, origin);
    const profiles = await readJson(profileResponse) as Array<{ actif?: unknown }> | null;
    if (!profiles?.length || profiles[0].actif !== true) {
      return reply({ error: "account_inactive" }, 403, origin);
    }

    const rolesUrl = new URL(`${supabaseUrl}/rest/v1/user_roles`);
    rolesUrl.searchParams.set("select", "role,etablissement_id");
    rolesUrl.searchParams.set("user_id", `eq.${user.id}`);
    const rolesResponse = await fetch(rolesUrl, { headers: serviceHeaders });
    if (!rolesResponse.ok) return reply({ error: "authorization_check_failed" }, 503, origin);
    const roles = await readJson(rolesResponse) as Array<{ role?: unknown; etablissement_id?: unknown }> | null;
    const allowedRole = roles?.some((row) =>
      ["dir", "admin"].includes(String(row.role)) && row.etablissement_id === schoolId
    );
    if (!allowedRole) return reply({ error: "school_payer_role_required" }, 403, origin);

    const schoolUrl = new URL(`${supabaseUrl}/rest/v1/etablissements`);
    schoolUrl.searchParams.set("select", "actif");
    schoolUrl.searchParams.set("id", `eq.${schoolId}`);
    schoolUrl.searchParams.set("limit", "1");
    const schoolResponse = await fetch(schoolUrl, { headers: serviceHeaders });
    if (!schoolResponse.ok) return reply({ error: "school_check_failed" }, 503, origin);
    const schools = await readJson(schoolResponse) as Array<{ actif?: unknown }> | null;
    if (!schools?.length || schools[0].actif !== true) {
      return reply({ error: "school_inactive" }, 403, origin);
    }

    // Count tenant-owned, non-archived students on the server. The browser never
    // supplies the student count used to resolve the price tier.
    const studentsUrl = new URL(`${supabaseUrl}/rest/v1/students`);
    studentsUrl.searchParams.set("select", "id");
    studentsUrl.searchParams.set("etablissement_id", `eq.${schoolId}`);
    studentsUrl.searchParams.set("archive", "eq.false");
    const studentsResponse = await fetch(studentsUrl, {
      headers: {
        ...serviceHeaders,
        prefer: "count=exact",
        range: "0-0",
      },
    });
    if (!studentsResponse.ok) return reply({ error: "student_count_unavailable" }, 503, origin);
    const contentRange = studentsResponse.headers.get("content-range");
    const countMatch = contentRange?.match(/\/(\d+)$/);
    if (!countMatch) return reply({ error: "student_count_unavailable" }, 503, origin);
    const activeStudentCount = Number(countMatch[1]);
    if (!Number.isSafeInteger(activeStudentCount) || activeStudentCount < 0) {
      return reply({ error: "student_count_unavailable" }, 503, origin);
    }

    // Expose a minimal billing state to authorised school operators. Do not
    // disclose payer IDs, provider references, checkout URLs or raw failure data.
    const nowIso = new Date().toISOString();
    const subscriptionUrl = new URL(`${supabaseUrl}/rest/v1/ks3_subscriptions`);
    subscriptionUrl.searchParams.set("select", "status,current_period_end,plan_id,school_subscriber_user_id");
    subscriptionUrl.searchParams.set("school_id", `eq.${schoolId}`);
    subscriptionUrl.searchParams.set("status", "in.(trial,active,past_due)");
    subscriptionUrl.searchParams.set("current_period_end", `gt.${nowIso}`);
    subscriptionUrl.searchParams.set("order", "created_at.desc");
    subscriptionUrl.searchParams.set("limit", "1");
    const subscriptionResponse = await fetch(subscriptionUrl, {
      headers: serviceHeaders,
      signal: AbortSignal.timeout(6000),
    });
    if (!subscriptionResponse.ok) return reply({ error: "subscription_status_unavailable" }, 503, origin);
    const subscriptions = await readJson(subscriptionResponse) as Array<{
      status?: string;
      current_period_end?: string;
      plan_id?: string;
      school_subscriber_user_id?: string;
    }> | null;
    const hasCurrentSubscription = Boolean(subscriptions?.length);

    let currentSubscription: {
      status: string;
      current_period_end: string;
      plan_name: string;
      billing_period_months: number;
    } | null = null;

    if (subscriptions?.length &&
        subscriptions[0].school_subscriber_user_id === user.id &&
        subscriptions[0].plan_id &&
        typeof subscriptions[0].current_period_end === "string") {
      const planUrl = new URL(`${supabaseUrl}/rest/v1/ks3_subscription_plans`);
      planUrl.searchParams.set("select", "name,billing_period_months");
      planUrl.searchParams.set("id", `eq.${subscriptions[0].plan_id}`);
      planUrl.searchParams.set("limit", "1");
      const planResponse = await fetch(planUrl, {
        headers: serviceHeaders,
        signal: AbortSignal.timeout(6000),
      });
      if (!planResponse.ok) return reply({ error: "subscription_plan_unavailable" }, 503, origin);
      const currentPlans = await readJson(planResponse) as Array<{
        name?: string;
        billing_period_months?: number;
      }> | null;
      if (!currentPlans?.length || typeof currentPlans[0].name !== "string") {
        return reply({ error: "subscription_plan_unavailable" }, 503, origin);
      }
      currentSubscription = {
        status: String(subscriptions[0].status ?? "active"),
        current_period_end: subscriptions[0].current_period_end,
        plan_name: currentPlans[0].name,
        billing_period_months: Number(currentPlans[0].billing_period_months),
      };
    }

    const checkoutUrl = new URL(`${supabaseUrl}/rest/v1/ks3_checkout_intents`);
    checkoutUrl.searchParams.set(
      "select",
      "payer_user_id,status,billing_period_months,created_at,expires_at",
    );
    checkoutUrl.searchParams.set("school_id", `eq.${schoolId}`);
    checkoutUrl.searchParams.set("order", "created_at.desc");
    checkoutUrl.searchParams.set("limit", "1");
    const checkoutResponse = await fetch(checkoutUrl, {
      headers: serviceHeaders,
      signal: AbortSignal.timeout(6000),
    });
    if (!checkoutResponse.ok) return reply({ error: "checkout_status_unavailable" }, 503, origin);
    const checkoutRows = await readJson(checkoutResponse) as Array<{
      status?: string;
      billing_period_months?: number;
      created_at?: string;
      payer_user_id?: string;
      expires_at?: string | null;
    }> | null;
    const latestCheckout = checkoutRows?.[0] ?? null;
    const lastCheckout = latestCheckout?.payer_user_id === user.id ? {
      status: String(latestCheckout.status ?? "unknown"),
      billing_period_months: Number(latestCheckout.billing_period_months),
      created_at: String(latestCheckout.created_at ?? ""),
      expires_at: latestCheckout.expires_at ?? null,
    } : null;
    const latestCheckoutStatus = String(latestCheckout?.status ?? "");
    const latestCheckoutPending =
      ["review_required"].includes(latestCheckoutStatus) ||
      (["created", "checkout_created"].includes(latestCheckoutStatus) &&
        (!latestCheckout?.expires_at || Date.parse(latestCheckout.expires_at) > Date.now()));
    const checkoutBlocked = hasCurrentSubscription || latestCheckoutPending;

    if (activeStudentCount === 0) {
      return reply({
        school_id: schoolId,
        active_student_count: 0,
        pricing_available: false,
        current_subscription: currentSubscription,
        last_checkout: lastCheckout,
        checkout_blocked: checkoutBlocked,
        billing_period_months: billingPeriodMonths,
        target_payment_provider: "opt_gateway",
        checkout_available: checkoutConfigurationReady(),
        checkout_started: false,
        payment_initiated: false,
        note: "Ajoutez au moins un élève actif pour déterminer la formule tarifaire de l'établissement.",
      }, 200, origin);
    }

    const pricingStudentCount = activeStudentCount;
    const resolverResponse = await fetch(
      `${supabaseUrl}/rest/v1/rpc/ks3_resolve_school_plan`,
      {
        method: "POST",
        headers: { ...serviceHeaders, "content-type": "application/json" },
        body: JSON.stringify({
          p_active_student_count: pricingStudentCount,
          p_billing_period_months: billingPeriodMonths,
        }),
      },
    );
    if (!resolverResponse.ok) return reply({ error: "plan_resolution_failed" }, 503, origin);
    const plans = await readJson(resolverResponse) as Array<{
      plan_id?: string;
      plan_code?: string;
      plan_name?: string;
      price_minor?: number;
      currency?: string;
      billing_period_months?: number;
      student_min?: number;
      student_max?: number | null;
    }> | null;
    if (!plans?.length || !plans[0].plan_id) {
      return reply({ error: "plan_not_found" }, 503, origin);
    }

    return reply({
      school_id: schoolId,
      active_student_count: activeStudentCount,
      pricing_student_count: pricingStudentCount,
      billing_period_months: billingPeriodMonths,
      plan: plans[0],
      current_subscription: currentSubscription,
      last_checkout: lastCheckout,
      checkout_blocked: checkoutBlocked,
      target_payment_provider: "opt_gateway",
      checkout_available: checkoutConfigurationReady(),
      checkout_started: false,
      payment_initiated: false,
      note: "Le tarif est calculé à partir des élèves actifs vérifiés côté serveur. Aucun checkout, aucune souscription et aucun paiement n'ont été lancés.",
    }, 200, origin);
  } catch {
    return reply({ error: "invalid_request" }, 400, origin);
  }
});
