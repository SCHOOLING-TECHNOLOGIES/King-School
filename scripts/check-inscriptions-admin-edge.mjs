import assert from "node:assert/strict";

const endpoint = process.env.KS_INSCRIPTIONS_ADMIN_URL ??
  "https://rwlauafxswyuxwortzeo.supabase.co/functions/v1/inscriptions-admin";

const preflight = await fetch(endpoint, {
  method: "OPTIONS",
  headers: {
    origin: "http://localhost:5173",
    "access-control-request-method": "POST",
    "access-control-request-headers": "authorization, apikey, content-type",
  },
  signal: AbortSignal.timeout(15000),
});
assert.equal(preflight.status, 204, "Le preflight doit être accepté pour l'origine de test");
assert.equal(
  preflight.headers.get("access-control-allow-origin"),
  "http://localhost:5173",
  "Le preflight doit retourner l'origine explicitement autorisée",
);
assert.match(
  preflight.headers.get("access-control-allow-methods") ?? "",
  /POST/,
  "Le CORS doit autoriser POST",
);

const vercelPreflight = await fetch(endpoint, {
  method: "OPTIONS",
  headers: {
    origin: "https://king-school-frontend.vercel.app",
    "access-control-request-method": "POST",
    "access-control-request-headers": "authorization, apikey, content-type",
  },
  signal: AbortSignal.timeout(15000),
});
assert.equal(vercelPreflight.status, 204, "Le vrai domaine Vercel du projet doit être autorisé");
assert.equal(
  vercelPreflight.headers.get("access-control-allow-origin"),
  "https://king-school-frontend.vercel.app",
);

const wrongMethod = await fetch(endpoint, {
  method: "GET",
  signal: AbortSignal.timeout(15000),
});
assert.ok([401, 405].includes(wrongMethod.status), "Un GET sans session valide doit être refusé par la passerelle JWT ou le contrôle de méthode");

const noSession = await fetch(endpoint, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ action: "list", data: {} }),
  signal: AbortSignal.timeout(15000),
});
assert.equal(noSession.status, 401, "Une action Direction doit exiger un JWT utilisateur");


const disallowedOrigin = await fetch(endpoint, {
  method: "OPTIONS",
  headers: {
    origin: "https://origin-not-allowed.invalid",
    "access-control-request-method": "POST",
    "access-control-request-headers": "authorization, apikey, content-type",
  },
  signal: AbortSignal.timeout(15000),
});
assert.equal(disallowedOrigin.status, 403, "Une origine non autorisée doit être refusée");

console.log("PASS inscriptions-admin HTTP — CORS local/Vercel, origine refusée, méthode et JWT obligatoire");
