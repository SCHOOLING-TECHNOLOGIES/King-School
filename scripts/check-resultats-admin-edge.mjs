import assert from "node:assert/strict";

const endpoint = process.env.KS_RESULTATS_ADMIN_URL ??
  "https://rwlauafxswyuxwortzeo.supabase.co/functions/v1/resultats-admin";

for (const origin of ["http://localhost:5173", "https://king-school-frontend.vercel.app"]) {
  const preflight = await fetch(endpoint, {
    method: "OPTIONS",
    headers: {
      origin,
      "access-control-request-method": "POST",
      "access-control-request-headers": "authorization, apikey, content-type",
    },
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(preflight.status, 204, `CORS doit autoriser ${origin}`);
  assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
}

const wrongMethod = await fetch(endpoint, {
  method: "GET",
  headers: { origin: "http://localhost:5173" },
  signal: AbortSignal.timeout(15000),
});
assert.equal(wrongMethod.status, 401, "La passerelle JWT doit refuser une requête sans session");

const noSession = await fetch(endpoint, {
  method: "POST",
  headers: {
    origin: "http://localhost:5173",
    "content-type": "application/json",
  },
  body: JSON.stringify({ action: "list-periods", data: {} }),
  signal: AbortSignal.timeout(15000),
});
assert.equal(noSession.status, 401, "Une session JWT est obligatoire");

const foreign = await fetch(endpoint, {
  method: "OPTIONS",
  headers: {
    origin: "https://origin-not-allowed.invalid",
    "access-control-request-method": "POST",
    "access-control-request-headers": "authorization, apikey, content-type",
  },
  signal: AbortSignal.timeout(15000),
});
assert.equal(foreign.status, 403, "Une origine étrangère doit être refusée");

console.log("PASS resultats-admin HTTP — CORS localhost/Vercel, JWT obligatoire, origine étrangère refusée");
