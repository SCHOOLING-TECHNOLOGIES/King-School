import { normaliserEcolesOuvertes, originePermise, originesAutorisees } from "../_shared/inscriptions.ts";

const headersJson = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

function reply(body: unknown, status = 200, origin?: string | null): Response {
  const headers: Record<string, string> = { ...headersJson, vary: "Origin" };
  if (origin && originePermise(origin, originesAutorisees(Deno.env.get("KS_ALLOWED_ORIGINS")))) {
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-headers"] = "authorization, apikey, content-type, x-client-info";
    headers["access-control-allow-methods"] = "GET, OPTIONS";
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function serviceHeaders(): Record<string, string> | null {
  const rawMap = Deno.env.get("SUPABASE_SECRET_KEYS");
  let secret: string | null = null;
  if (rawMap) {
    try {
      const parsed = JSON.parse(rawMap) as Record<string, unknown>;
      const candidate = parsed.default;
      if (typeof candidate === "string" && candidate.trim()) secret = candidate;
    } catch { return null; }
  }
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const key = secret ?? legacy;
  if (!key) return null;
  const headers: Record<string, string> = { apikey: key };
  if (!secret && legacy) headers.authorization = `Bearer ${legacy}`;
  return headers;
}

async function lireJson<T>(url: URL, headers: Record<string, string>): Promise<T | null> {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("supabase_read_failed");
  return await response.json() as T;
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin");
  const allowed = originesAutorisees(Deno.env.get("KS_ALLOWED_ORIGINS"));

  if (request.method === "OPTIONS") {
    if (!originePermise(origin, allowed)) return new Response(null, { status: 403 });
    const headers: Record<string, string> = {
      "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
      "access-control-allow-methods": "GET, OPTIONS",
      vary: "Origin",
    };
    if (origin) headers["access-control-allow-origin"] = origin;
    return new Response(null, { status: 204, headers });
  }

  if (request.method !== "GET") return reply({ error: "method_not_allowed" }, 405, origin);
  if (!originePermise(origin, allowed)) return reply({ error: "origin_not_allowed" }, 403);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const service = serviceHeaders();
  if (!supabaseUrl || !service) return reply({ error: "server_configuration_error" }, 500, origin);

  try {
    const schoolsUrl = new URL(`${supabaseUrl}/rest/v1/etablissements`);
    schoolsUrl.searchParams.set("select", "id,nom,ville,annee_scolaire");
    schoolsUrl.searchParams.set("actif", "eq.true");
    schoolsUrl.searchParams.set("inscriptions_ouvertes", "eq.true");
    schoolsUrl.searchParams.set("order", "nom.asc");
    const schools = await lireJson<Array<{
      id: string; nom: string; ville: string | null; annee_scolaire: string;
    }>>(schoolsUrl, service);
    if (!schools?.length) return reply([], 200, origin);

    const ids = schools.map((school) => school.id);
    const classesUrl = new URL(`${supabaseUrl}/rest/v1/classes`);
    classesUrl.searchParams.set("select", "etablissement_id,annee_scolaire,niveau");
    classesUrl.searchParams.set("etablissement_id", `in.(${ids.join(",")})`);
    classesUrl.searchParams.set("archivee", "eq.false");
    const classes = await lireJson<Array<{
      etablissement_id: string; annee_scolaire: string; niveau: string;
    }>>(classesUrl, service);

    return reply(normaliserEcolesOuvertes(schools, classes ?? []), 200, origin);
  } catch {
    return reply({ error: "schools_unavailable" }, 503, origin);
  }
});
