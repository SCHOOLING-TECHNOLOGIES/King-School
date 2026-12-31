
import { assertEquals } from "jsr:@std/assert@1";
import {
  autoriserActionInscriptionAdmin,
  codeResultatsAleatoire,
  identiteEcole,
  uuidValide,
} from "./inscriptions-admin.ts";

Deno.test("roles autorises pour la lecture et le traitement", () => {
  for (const role of ["dir", "direction", "admin"]) {
    assertEquals(autoriserActionInscriptionAdmin(role, "list"), true);
    assertEquals(autoriserActionInscriptionAdmin(role, "read"), true);
    assertEquals(autoriserActionInscriptionAdmin(role, "accept"), true);
    assertEquals(autoriserActionInscriptionAdmin(role, "refuse"), true);
  }
  for (const role of ["parent", "prof", "surv", "disc", "caisse", "plateforme", "minedu_admin"]) {
    assertEquals(autoriserActionInscriptionAdmin(role, "list"), false);
    assertEquals(autoriserActionInscriptionAdmin(role, "accept"), false);
  }
});

Deno.test("seul le Prefet peut changer les services publics", () => {
  assertEquals(autoriserActionInscriptionAdmin("dir", "services"), true);
  assertEquals(autoriserActionInscriptionAdmin("direction", "services"), false);
  assertEquals(autoriserActionInscriptionAdmin("admin", "services"), false);
});

Deno.test("la creation de codes resultats est reservee au Prefet et a la Direction", () => {
  assertEquals(autoriserActionInscriptionAdmin("dir", "create-results-code"), true);
  assertEquals(autoriserActionInscriptionAdmin("direction", "create-results-code"), true);
  assertEquals(autoriserActionInscriptionAdmin("admin", "create-results-code"), false);
});

Deno.test("les actions inconnues et les UUID malformes sont refuses", () => {
  assertEquals(autoriserActionInscriptionAdmin("dir", "drop-database"), false);
  assertEquals(uuidValide("10000000-0000-4000-8000-000000000001"), true);
  assertEquals(uuidValide("not-an-id"), false);
});

Deno.test("le code resultat reste dans l'alphabet facile a recopier et au bon format", () => {
  const code = codeResultatsAleatoire(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]));
  assertEquals(code.length, 11);
  assertEquals(code[5], "-");
  assertEquals([...code.replace("-", "")].every((c) => "ABCDEFGHJKMNPQRSTUVWXYZ23456789".includes(c)), true);
});

Deno.test("normalise les identites pour comparer les doublons scolaires", () => {
  assertEquals(identiteEcole("  M'Bala  Jean  Élie "), "m bala jean elie");
});
