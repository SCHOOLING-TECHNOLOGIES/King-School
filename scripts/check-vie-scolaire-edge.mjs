import assert from "node:assert/strict";

const endpoint = process.env.KS_VIE_SCOLAIRE_URL ??
  "https://rwlauafxswyuxwortzeo.supabase.co/functions/v1/vie-scolaire";

async function options(origin) {
  return await fetch(endpoint, {
    method: "OPTIONS",
    headers: {
      origin,
      "access-control-request-method": "POST",
      "access-control-request-headers": "authorization, apikey, content-type",
    },
    signal: AbortSignal.timeout(15000),
  });
}

const local = await options("http://localhost:5173");
assert.equal(local.status, 204);
assert.equal(local.headers.get("access-control-allow-origin"), "http://localhost:5173");

const vercel = await options("https://king-school-frontend.vercel.app");
assert.equal(vercel.status, 204);
assert.equal(vercel.headers.get("access-control-allow-origin"), "https://king-school-frontend.vercel.app");

const denied = await options("https://origin-not-allowed.invalid");
assert.equal(denied.status, 403);

const get = await fetch(endpoint, { method: "GET", signal: AbortSignal.timeout(15000) });
assert.equal(get.status, 401, "La fonction doit exiger un JWT");

const post = await fetch(endpoint, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ operation: "listerIncidents", data: {} }),
  signal: AbortSignal.timeout(15000),
});
assert.equal(post.status, 401, "Les opérations doivent refuser les requêtes sans session");

console.log("PASS vie-scolaire HTTP — CORS local/Vercel, refus origine, méthode et JWT");
