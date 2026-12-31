import { assertEquals } from "jsr:@std/assert@1";
import {
  formaterTelephoneCompte,
  identifiantTelephoneCompte,
  masquerTelephoneCompte,
  normaliserTelephoneCompte,
  peutGererCompteEdge,
  rolesCompatiblesCompte,
  rolesOrdonnesCompte,
  validerCompteCreate,
  validerCompteEcole,
  validerNouveauMdp,
} from "./comptes.ts";

const phone = "+243812345678";
const actor = { userId: "10000000-0000-4000-8000-000000000001", role: "dir" as const, schoolId: "10000000-0000-4000-8000-000000000010" };

Deno.test("les téléphones RDC sont normalisés, masqués et rendus au format lisible", () => {
  assertEquals(normaliserTelephoneCompte("081 234 5678"), phone);
  assertEquals(normaliserTelephoneCompte("812345678"), phone);
  assertEquals(normaliserTelephoneCompte("+243812345678"), phone);
  assertEquals(normaliserTelephoneCompte("bad"), null);
  assertEquals(identifiantTelephoneCompte(phone), "243812345678@tel.scolink.local");
  assertEquals(masquerTelephoneCompte(phone), "+243 812 ••• •78");
  assertEquals(formaterTelephoneCompte(phone), "+243 812 345 678");
});

Deno.test("les combinaisons de rôles respectent le cumul Parent et DA+DE", () => {
  assertEquals(rolesCompatiblesCompte(["prof"]), true);
  assertEquals(rolesCompatiblesCompte(["prof", "parent"]), true);
  assertEquals(rolesCompatiblesCompte(["admin", "direction"]), true);
  assertEquals(rolesCompatiblesCompte(["admin", "direction", "parent"]), true);
  assertEquals(rolesCompatiblesCompte(["prof", "disc"]), false);
  assertEquals(rolesCompatiblesCompte(["plateforme", "parent"]), false);
  assertEquals(rolesCompatiblesCompte(["prof", "prof"]), false);
  assertEquals(rolesOrdonnesCompte(["parent", "prof"]), ["prof", "parent"]);
});

Deno.test("le Préfet gère seulement les comptes de son école, jamais lui-même", () => {
  const sameSchool = { userId: "10000000-0000-4000-8000-000000000002", role: "prof" as const, roles: ["prof" as const], schoolId: actor.schoolId };
  assertEquals(peutGererCompteEdge(actor, sameSchool), true);
  assertEquals(peutGererCompteEdge(actor, { ...sameSchool, schoolId: "10000000-0000-4000-8000-000000000011" }), false);
  assertEquals(peutGererCompteEdge(actor, { ...sameSchool, userId: actor.userId }), false);
  assertEquals(peutGererCompteEdge(actor, { ...sameSchool, role: "plateforme", roles: ["plateforme"], schoolId: null }), false);
});

Deno.test("la Plateforme gère les Préfets et les comptes Ministère globaux seulement", () => {
  const platform = { userId: actor.userId, role: "plateforme" as const, schoolId: null };
  assertEquals(peutGererCompteEdge(platform, {
    userId: "10000000-0000-4000-8000-000000000002", role: "dir", roles: ["dir"], schoolId: actor.schoolId,
  }), true);
  assertEquals(peutGererCompteEdge(platform, {
    userId: "10000000-0000-4000-8000-000000000003", role: "minedu_admin", roles: ["minedu_admin"], schoolId: null,
  }), true);
  assertEquals(peutGererCompteEdge(platform, {
    userId: "10000000-0000-4000-8000-000000000004", role: "prof", roles: ["prof"], schoolId: actor.schoolId,
  }), false);
  assertEquals(peutGererCompteEdge(platform, {
    userId: "10000000-0000-4000-8000-000000000005", role: "minedu_admin", roles: ["minedu_admin"], schoolId: actor.schoolId,
  }), false);
});

Deno.test("valide les formulaires de création de compte et d'école sans renvoyer le mot de passe ailleurs", () => {
  const account = validerCompteCreate({ nom: "Aline Mwamba", telephone: "081 234 5678", roles: ["prof"], motDePasse: "securite-123" });
  assertEquals(account.ok, true);
  if (account.ok) assertEquals(account.value.phone, phone);
  assertEquals(validerCompteCreate({ nom: "A", telephone: "bad", roles: ["prof"], motDePasse: "123" }).ok, false);
  const school = validerCompteEcole({
    nom: "King School", ville: "Kinshasa", anneeScolaire: "2026-2027",
    prefetNom: "Mwamba Aline", prefetTelephone: "081 234 5678", motDePasse: "securite-123",
  });
  assertEquals(school.ok, true);
  assertEquals(validerCompteEcole({ nom: "K", ville: "", anneeScolaire: "2026", prefetNom: "", prefetTelephone: "x", motDePasse: "short" }).ok, false);
  assertEquals(validerNouveauMdp("securite-123"), true);
  assertEquals(validerNouveauMdp("short"), false);
});
