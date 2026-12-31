import assert from "node:assert/strict";

const endpoint = process.env.KS_RESULTATS_PUBLIC_URL ??
  "https://rwlauafxswyuxwortzeo.supabase.co/functions/v1/resultats-public";

const preflight = await fetch(endpoint, {
  method: "OPTIONS",
  headers: {
    origin: "http://localhost:5173",
    "access-control-request-method": "POST",
    "access-control-request-headers": "content-type",
  },
  signal: AbortSignal.timeout(15000),
});
assert.equal(preflight.status, 204, "Le preflight doit être accepté");
assert.equal(preflight.headers.get("access-control-allow-origin"), "http://localhost:5173");

const vercelPreflight = await fetch(endpoint, {
  method: "OPTIONS",
  headers: {
    origin: "https://king-school-frontend.vercel.app",
    "access-control-request-method": "POST",
    "access-control-request-headers": "content-type",
  },
  signal: AbortSignal.timeout(15000),
});
assert.equal(vercelPreflight.status, 204, "Le domaine Vercel du projet doit être autorisé");
assert.equal(
  vercelPreflight.headers.get("access-control-allow-origin"),
  "https://king-school-frontend.vercel.app",
);

const wrongMethod = await fetch(endpoint, { method: "GET", signal: AbortSignal.timeout(15000) });
assert.equal(wrongMethod.status, 405, "Les résultats publics doivent utiliser POST");

const invalid = await fetch(endpoint, {
  method: "POST",
  headers: {
    origin: "http://localhost:5173",
    "content-type": "application/json",
  },
  body: JSON.stringify({ matricule: "", code: "" }),
  signal: AbortSignal.timeout(15000),
});
assert.equal(invalid.status, 200, "Une saisie invalide doit être un refus métier, pas une erreur serveur");
const payload = await invalid.json();
assert.equal(payload.ok, false);
assert.equal(typeof payload.erreur, "string");

const deniedOrigin = await fetch(endpoint, {
  method: "POST",
  headers: {
    origin: "https://origin-not-allowed.invalid",
    "content-type": "application/json",
  },
  body: JSON.stringify({ matricule: "", code: "" }),
  signal: AbortSignal.timeout(15000),
});
assert.equal(deniedOrigin.status, 403, "Une origine non autorisée doit être refusée");

console.log("PASS resultats-public HTTP — preflight, POST public, validation et refus CORS");
