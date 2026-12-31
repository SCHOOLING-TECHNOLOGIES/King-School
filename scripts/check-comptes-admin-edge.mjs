import assert from "node:assert/strict";

const endpoint = process.env.KS_COMPTES_URL ??
  "https://rwlauafxswyuxwortzeo.supabase.co/functions/v1/comptes-admin";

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
assert.equal(get.status, 401, "La fonction Comptes doit exiger un JWT");

const post = await fetch(endpoint, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ action: "get-context", data: {} }),
  signal: AbortSignal.timeout(15000),
});
assert.equal(post.status, 401, "Le contexte ne doit pas être accessible sans session");

console.log("PASS comptes HTTP — CORS local/Vercel, refus origine, méthode et JWT");
