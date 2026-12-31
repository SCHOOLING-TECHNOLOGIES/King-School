import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const jsonHeaders = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };

function origins() {
  return (Deno.env.get("KS_ALLOWED_ORIGINS") ?? "http://localhost:3000,http://localhost:5173")
    .split(",").map((item) => item.trim()).filter(Boolean);
}
function reply(body: unknown, status = 200, origin?: string | null) {
  const headers: Record<string, string> = { ...jsonHeaders, "vary": "Origin" };
  if (origin && origins().includes(origin)) {
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-headers"] = "authorization, apikey, content-type, x-client-info";
    headers["access-control-allow-methods"] = "POST, OPTIONS";
  }
  return new Response(JSON.stringify(body), { status, headers });
}
function validUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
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

  // New sb_secret keys must be sent in apikey only. Legacy service_role keys
  // are JWTs and also retain the Authorization header for backward compatibility.
  const serviceHeaders: Record<string, string> = { apikey: serviceKey };
  if (!secretKey && legacyServiceRoleKey) {
    serviceHeaders.authorization = `Bearer ${legacyServiceRoleKey}`;
  }

  return { supabaseUrl, publishableKey, serviceHeaders };
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin");
  if (request.method === "OPTIONS") {
    if (origin && !origins().includes(origin)) return new Response(null, { status: 403 });
    const headers: Record<string, string> = {
      "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
      "access-control-allow-methods": "POST, OPTIONS",
      "vary": "Origin"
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
    const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: publishableKey, authorization: `Bearer ${token}` }
    });
    if (!userResponse.ok) return reply({ error: "unauthorized" }, 401, origin);
    const user = await userResponse.json();
    if (!validUuid(user?.id)) return reply({ error: "unauthorized" }, 401, origin);

    const profileUrl = new URL(`${supabaseUrl}/rest/v1/profiles`);
    profileUrl.searchParams.set("select", "actif");
    profileUrl.searchParams.set("id", `eq.${user.id}`);
    profileUrl.searchParams.set("limit", "1");
    const profileResponse = await fetch(profileUrl, { headers: serviceHeaders });
    if (!profileResponse.ok) return reply({ error: "account_check_failed" }, 503, origin);
    const profiles = await profileResponse.json();
    if (!profiles.length || profiles[0].actif !== true) {
      return reply({ error: "account_inactive" }, 403, origin);
    }

    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > 4096) {
      return reply({ error: "request_too_large" }, 413, origin);
    }
    const body = JSON.parse(rawBody);
    const audience = body?.audience;
    const quotaCode = body?.quota_code;
    const units = body?.units ?? 1;
    if (!["school", "parent"].includes(audience) ||
        typeof quotaCode !== "string" || !/^[a-z0-9_]{2,50}$/.test(quotaCode) ||
        !Number.isInteger(units) || units < 1 || units > 10000) {
      return reply({ error: "invalid_request" }, 400, origin);
    }

    const roleUrl = new URL(`${supabaseUrl}/rest/v1/user_roles`);
    roleUrl.searchParams.set("select", "role,etablissement_id");
    roleUrl.searchParams.set("user_id", `eq.${user.id}`);
    const roleResponse = await fetch(roleUrl, { headers: serviceHeaders });
    if (!roleResponse.ok) return reply({ error: "authorization_check_failed" }, 503, origin);
    const roles = await roleResponse.json();

    let schoolId: string | null = null;
    if (audience === "parent") {
      if (!roles.some((row: { role: string }) => row.role === "parent")) {
        return reply({ error: "parent_role_required" }, 403, origin);
      }
    } else {
      schoolId = body?.school_id;
      if (!validUuid(schoolId) || !roles.some((row: { role: string; etablissement_id: string }) =>
        row.role === "dir" && row.etablissement_id === schoolId)) {
        return reply({ error: "prefet_role_required" }, 403, origin);
      }

      const schoolUrl = new URL(`${supabaseUrl}/rest/v1/etablissements`);
      schoolUrl.searchParams.set("select", "actif");
      schoolUrl.searchParams.set("id", `eq.${schoolId}`);
      schoolUrl.searchParams.set("limit", "1");
      const schoolResponse = await fetch(schoolUrl, { headers: serviceHeaders });
      if (!schoolResponse.ok) return reply({ error: "school_check_failed" }, 503, origin);
      const schools = await schoolResponse.json();
      if (!schools.length || schools[0].actif !== true) {
        return reply({ error: "school_inactive" }, 403, origin);
      }

      const subUrl = new URL(`${supabaseUrl}/rest/v1/ks3_subscriptions`);
      subUrl.searchParams.set("select", "school_subscriber_user_id");
      subUrl.searchParams.set("school_id", `eq.${schoolId}`);
      subUrl.searchParams.set("status", "in.(trial,active,past_due)");
      subUrl.searchParams.set("limit", "1");
      const subResponse = await fetch(subUrl, { headers: serviceHeaders });
      if (!subResponse.ok) return reply({ error: "subscription_check_failed" }, 503, origin);
      const subscriptions = await subResponse.json();
      if (subscriptions.length && subscriptions[0].school_subscriber_user_id !== user.id) {
        return reply({ error: "subscription_holder_only" }, 403, origin);
      }
    }

    const rpcResponse = await fetch(`${supabaseUrl}/rest/v1/rpc/ks3_consume_quota`, {
      method: "POST",
      headers: { ...serviceHeaders, "content-type": "application/json" },
      body: JSON.stringify({
        p_audience: audience,
        p_owner_id: user.id,
        p_school_id: schoolId,
        p_quota_code: quotaCode,
        p_units: units
      })
    });
    if (!rpcResponse.ok) return reply({ error: "quota_service_unavailable" }, 503, origin);
    const result = await rpcResponse.json();
    return reply(result, result?.allowed === false ? 429 : 200, origin);
  } catch {
    return reply({ error: "invalid_request" }, 400, origin);
  }
});
