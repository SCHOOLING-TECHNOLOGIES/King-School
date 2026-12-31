import assert from "node:assert/strict";

const endpoint = process.env.KS_SCOLARITE_QUERIES_URL ??
  "https://rwlauafxswyuxwortzeo.supabase.co/functions/v1/scolarite-queries";

async function preflight(origin: string) {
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

const local = await preflight("http://localhost:5173");
assert.equal(local.status, 204, "Le préflight localhost doit être accepté");
assert.equal(local.headers.get("access-control-allow-origin"), "http://localhost:5173");

const vercel = await preflight("https://king-school-frontend.vercel.app");
assert.equal(vercel.status, 204, "Le préflight Vercel doit être accepté");
assert.equal(vercel.headers.get("access-control-allow-origin"), "https://king-school-frontend.vercel.app");

const denied = await preflight("https://origin-not-allowed.invalid");
assert.equal(denied.status, 403, "Une origine inconnue doit être refusée");

const get = await fetch(endpoint, { method: "GET", signal: AbortSignal.timeout(15000) });
assert.ok([401, 405].includes(get.status), "GET ou absence de JWT doit être refusé");

const post = await fetch(endpoint, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ action: "list-classes", data: {} }),
  signal: AbortSignal.timeout(15000),
});
assert.equal(post.status, 401, "Les données scolaires exigent une session utilisateur");

console.log("PASS scolarite-queries HTTP — CORS local/Vercel, refus origine, POST JWT et méthode");
