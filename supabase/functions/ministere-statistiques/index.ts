import { ministereStatsReleaseAllowed, normaliserStatistiquesMinistere } from "../_shared/ministere.ts";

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

function defaultKeyFromMap(variableName: string): string | null {
  const raw = Deno.env.get(variableName);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const value = parsed.default;
    return typeof value === "string" && value.trim() ? value : null;
  } catch {
    return null;
  }
}

function getKeys() {
  const url = Deno.env.get("SUPABASE_URL");
  const publishable =
    defaultKeyFromMap("SUPABASE_PUBLISHABLE_KEYS") ??
    Deno.env.get("SUPABASE_ANON_KEY") ??
    null;
  const secret = defaultKeyFromMap("SUPABASE_SECRET_KEYS");
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const service = secret ?? legacy ?? null;
  if (!url || !publishable || !service) return null;

  const serviceHeaders: Record<string, string> = { apikey: service };
  if (!secret && legacy) serviceHeaders.authorization = `Bearer ${legacy}`;
  return { url, publishable, serviceHeaders };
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

  const keys = getKeys();
  if (!keys) return reply({ error: "server_configuration_error" }, 500, origin);

  try {
    const authResponse = await fetch(`${keys.url}/auth/v1/user`, {
      headers: { apikey: keys.publishable, authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!authResponse.ok) return reply({ error: "unauthorized" }, 401, origin);
    const user = await readJson(authResponse) as { id?: string } | null;
    if (!user?.id || typeof user.id !== "string") return reply({ error: "unauthorized" }, 401, origin);

    const profileUrl = new URL(`${keys.url}/rest/v1/profiles`);
    profileUrl.searchParams.set("select", "actif");
    profileUrl.searchParams.set("id", `eq.${user.id}`);
    profileUrl.searchParams.set("limit", "2");
    const profileResponse = await fetch(profileUrl, {
      headers: keys.serviceHeaders,
      signal: AbortSignal.timeout(8000),
    });
    if (!profileResponse.ok) return reply({ error: "account_check_failed" }, 503, origin);
    const profiles = await readJson(profileResponse) as Array<{ actif?: boolean }> | null;
    if (!profiles || profiles.length !== 1 || profiles[0].actif !== true) {
      return reply({ error: "ministry_account_inactive_or_ambiguous" }, 403, origin);
    }

    const activeRoleUrl = new URL(`${keys.url}/rest/v1/user_roles`);
    activeRoleUrl.searchParams.set("select", "role,etablissement_id");
    activeRoleUrl.searchParams.set("user_id", `eq.${user.id}`);
    activeRoleUrl.searchParams.set("limit", "3");
    const activeRoleResponse = await fetch(activeRoleUrl, {
      headers: keys.serviceHeaders,
      signal: AbortSignal.timeout(8000),
    });
    if (!activeRoleResponse.ok) return reply({ error: "role_check_failed" }, 503, origin);
    const activeRoles = await readJson(activeRoleResponse) as Array<{
      role?: string;
      etablissement_id?: string | null;
    }> | null;

    const assignedRoleUrl = new URL(`${keys.url}/rest/v1/roles_attribues`);
    assignedRoleUrl.searchParams.set("select", "role,etablissement_id");
    assignedRoleUrl.searchParams.set("user_id", `eq.${user.id}`);
    assignedRoleUrl.searchParams.set("limit", "3");
    const assignedRoleResponse = await fetch(assignedRoleUrl, {
      headers: keys.serviceHeaders,
      signal: AbortSignal.timeout(8000),
    });
    if (!assignedRoleResponse.ok) return reply({ error: "role_assignment_check_failed" }, 503, origin);
    const assignedRoles = await readJson(assignedRoleResponse) as Array<{
      role?: string;
      etablissement_id?: string | null;
    }> | null;

    const validMinistryAccount =
      activeRoles?.length === 1 &&
      activeRoles[0].role === "minedu_admin" &&
      activeRoles[0].etablissement_id === null &&
      assignedRoles?.length === 1 &&
      assignedRoles[0].role === "minedu_admin" &&
      assignedRoles[0].etablissement_id === null;

    if (!validMinistryAccount) {
      return reply({ error: "minedu_admin_role_required" }, 403, origin);
    }

    if (!ministereStatsReleaseAllowed(
      Deno.env.get("KS_MINISTRY_STATS_ENABLED"),
      Deno.env.get("KS_MINISTRY_STATS_POLICY_APPROVED"),
    )) {
      return reply({ error: "ministry_statistics_not_activated" }, 503, origin);
    }

    const rpcResponse = await fetch(`${keys.url}/rest/v1/rpc/statistiques_ministere`, {
      method: "POST",
      headers: { ...keys.serviceHeaders, "content-type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(12000),
    });
    if (!rpcResponse.ok) return reply({ error: "statistics_unavailable" }, 503, origin);
    const raw = await readJson(rpcResponse);
    const statistiques = normaliserStatistiquesMinistere(raw);
    if (!statistiques) return reply({ error: "statistics_payload_rejected" }, 503, origin);

    return reply({ statistiques }, 200, origin);
  } catch {
    return reply({ error: "ministry_statistics_unavailable" }, 503, origin);
  }
});
