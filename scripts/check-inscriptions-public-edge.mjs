import assert from "node:assert/strict";

const endpoint = process.env.KS_INSCRIPTIONS_PUBLIC_URL ??
  "https://rwlauafxswyuxwortzeo.supabase.co/functions/v1/inscriptions-public";

const allowed = await fetch(endpoint, {
  method: "GET",
  headers: { origin: "http://localhost:5173" },
  signal: AbortSignal.timeout(15000),
});
assert.equal(allowed.status, 200, "GET public autorisé doit répondre 200");
assert.equal(
  allowed.headers.get("access-control-allow-origin"),
  "http://localhost:5173",
  "CORS doit autoriser uniquement l'origine de test déclarée",
);
const payload = await allowed.json();
assert.ok(Array.isArray(payload), "La réponse publique doit être un tableau");
for (const school of payload) {
  assert.deepEqual(
    Object.keys(school).sort(),
    ["anneeScolaire", "id", "niveaux", "nom", "ville"].sort(),
    "La réponse ne doit exposer que les champs publics attendus",
  );
  assert.equal(typeof school.id, "string");
  assert.equal(typeof school.nom, "string");
  assert.equal(typeof school.ville, "string");
  assert.equal(typeof school.anneeScolaire, "string");
  assert.ok(Array.isArray(school.niveaux) && school.niveaux.length > 0);
  assert.equal(new Set(school.niveaux).size, school.niveaux.length);
}

const denied = await fetch(endpoint, {
  method: "GET",
  headers: { origin: "https://origin-not-allowed.invalid" },
  signal: AbortSignal.timeout(15000),
});
assert.equal(denied.status, 403, "Une origine non autorisée doit être refusée");

const wrongMethod = await fetch(endpoint, {
  method: "POST",
  headers: { origin: "http://localhost:5173" },
  signal: AbortSignal.timeout(15000),
});
assert.equal(wrongMethod.status, 405, "Les écritures ne doivent pas être acceptées");

console.log(`PASS inscriptions-public HTTP — ${payload.length} école(s), CORS autorisé/refusé, POST refusé`);
