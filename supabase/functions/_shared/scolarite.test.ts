import { assertEquals } from "jsr:@std/assert@1";
import {
  classeEtElevePermis,
  inFilter,
  peutInscrireScolarite,
  peutVoirDetailsEleve,
  peutVoirHistoriqueEleve,
  roleAutorise,
} from "./scolarite.ts";

Deno.test("l'accès aux listes/classes respecte les rôles actifs", () => {
  for (const role of ["dir", "direction", "admin", "disc", "surv", "caisse", "prof", "parent"]) {
    assertEquals(roleAutorise(role, "list-classes"), true);
    assertEquals(roleAutorise(role, "list-students"), true);
  }
  assertEquals(roleAutorise("plateforme", "list-classes"), false);
  assertEquals(roleAutorise("parent", "list-subjects"), true);
  assertEquals(roleAutorise("caisse", "list-subjects"), false);
});

Deno.test("seuls les rôles d'inscription peuvent voir les parents disponibles et l'historique", () => {
  for (const role of ["dir", "direction", "admin"]) {
    assertEquals(roleAutorise(role, "list-parents"), true);
    assertEquals(peutInscrireScolarite(role), true);
    assertEquals(peutVoirHistoriqueEleve(role), true);
  }
  for (const role of ["prof", "parent", "disc", "surv", "caisse"]) {
    assertEquals(roleAutorise(role, "list-parents"), false);
    assertEquals(peutInscrireScolarite(role), false);
    assertEquals(peutVoirHistoriqueEleve(role), false);
  }
});

Deno.test("les détails personnels sont réservés au Préfet, à la Direction, au DA et au Parent lié", () => {
  for (const role of ["dir", "direction", "admin", "parent"]) {
    assertEquals(peutVoirDetailsEleve(role), true);
  }
  for (const role of ["prof", "disc", "surv", "caisse"]) {
    assertEquals(peutVoirDetailsEleve(role), false);
  }
});

Deno.test("un professeur ne voit que les classes qui lui sont affectées", () => {
  assertEquals(classeEtElevePermis("prof", "a", ["a", "b"], null), true);
  assertEquals(classeEtElevePermis("prof", "c", ["a", "b"], null), false);
});

Deno.test("un Parent ne voit que ses élèves explicitement liés", () => {
  assertEquals(classeEtElevePermis("parent", "a", null, ["student-a"], "student-a"), true);
  assertEquals(classeEtElevePermis("parent", "a", null, ["student-a"], "student-b"), false);
  assertEquals(classeEtElevePermis("parent", "a", null, null, "student-a"), false);
});

Deno.test("les filtres PostgREST IN nécessitent une liste non vide", () => {
  assertEquals(inFilter(["a", "b"]), "in.(a,b)");
  let rejected = false;
  try { inFilter([]); } catch { rejected = true; }
  assertEquals(rejected, true);
});
