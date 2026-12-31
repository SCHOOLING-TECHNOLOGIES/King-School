import { assertEquals } from "jsr:@std/assert@1";
import {
  identifiantInterneCompte,
  masquerTelephoneCompte,
  motDePasseCompteValide,
  normaliserTelephoneCompte,
  nomCompteValide,
  peutGererCompte,
  rolesCompatiblesCompte,
  rolesPrefetValides,
  trierRolesCompte,
  uuidCompteValide,
} from "./comptes-admin.ts";

Deno.test("normalisation et masquage des numéros de téléphone", () => {
  assertEquals(normaliserTelephoneCompte("081 234 5678"), "+243812345678");
  assertEquals(normaliserTelephoneCompte("+243812345678"), "+243812345678");
  assertEquals(normaliserTelephoneCompte("invalid"), null);
  assertEquals(identifiantInterneCompte("+243812345678"), "243812345678@tel.scolink.local");
  assertEquals(masquerTelephoneCompte("+243812345678"), "+243 812 ••• •78");
});

Deno.test("validation des noms, mots de passe et UUID", () => {
  assertEquals(nomCompteValide("Aline Mwamba"), true);
  assertEquals(nomCompteValide("A"), false);
  assertEquals(motDePasseCompteValide("secret123"), true);
  assertEquals(motDePasseCompteValide("short"), false);
  assertEquals(uuidCompteValide("c0a80101-0000-4000-8000-000000000001"), true);
  assertEquals(uuidCompteValide("bad-id"), false);
});

Deno.test("règles de cumul des rôles identiques au modèle métier", () => {
  assertEquals(rolesCompatiblesCompte(["prof", "parent"]), true);
  assertEquals(rolesCompatiblesCompte(["direction", "admin"]), true);
  assertEquals(rolesCompatiblesCompte(["prof", "admin"]), false);
  assertEquals(rolesCompatiblesCompte(["plateforme", "dir"]), false);
  assertEquals(rolesPrefetValides(["prof", "parent"]), true);
  assertEquals(rolesPrefetValides(["dir"]), false);
  assertEquals(trierRolesCompte(["parent", "prof"]), ["prof", "parent"]);
});

Deno.test("le Préfet gère uniquement les rôles de sa propre école, jamais lui-même", () => {
  const actor = { userId: "c0a80101-0000-4000-8000-000000000001", role: "dir" as const, etablissementId: "c0a80101-0000-4000-8000-000000000002" };
  const target = { userId: "c0a80101-0000-4000-8000-000000000003", role: "prof" as const, roles: ["prof", "parent"] as const, etablissementId: actor.etablissementId };
  assertEquals(peutGererCompte(actor, target), true);
  assertEquals(peutGererCompte(actor, { ...target, userId: actor.userId }), false);
  assertEquals(peutGererCompte(actor, { ...target, etablissementId: "c0a80101-0000-4000-8000-000000000004" }), false);
  assertEquals(peutGererCompte(actor, { ...target, role: "plateforme", roles: ["plateforme"], etablissementId: null }), false);
});

Deno.test("la Plateforme gère les Préfets et les comptes Ministère uniquement", () => {
  const actor = { userId: "c0a80101-0000-4000-8000-000000000001", role: "plateforme" as const, etablissementId: null };
  assertEquals(peutGererCompte(actor, { role: "dir", etablissementId: "c0a80101-0000-4000-8000-000000000002" }), true);
  assertEquals(peutGererCompte(actor, { role: "minedu_admin", etablissementId: null }), true);
  assertEquals(peutGererCompte(actor, { role: "prof", etablissementId: "c0a80101-0000-4000-8000-000000000002" }), false);
});
