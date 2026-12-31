import { assertEquals } from "jsr:@std/assert@1";
import {
  dateISOValide,
  plagePresencesValide,
  roleVieAutorise,
  tousAppelRenseignes,
  uuidVieValide,
} from "./vie-scolaire.ts";

const id = "10000000-0000-4000-8000-000000000001";

Deno.test("les actions d'appel et de présence respectent les rôles", () => {
  for (const role of ["dir", "prof", "surv"]) {
    assertEquals(roleVieAutorise(role, "create-session"), true);
    assertEquals(roleVieAutorise(role, "save-presences"), true);
  }
  for (const role of ["direction", "disc", "parent", "admin", "caisse"]) {
    assertEquals(roleVieAutorise(role, "create-session"), false);
  }
});

Deno.test("les incidents et sanctions gardent leurs droits métier distincts", () => {
  assertEquals(roleVieAutorise("prof", "create-incident"), true);
  assertEquals(roleVieAutorise("surv", "create-incident"), true);
  assertEquals(roleVieAutorise("direction", "create-incident"), false);
  assertEquals(roleVieAutorise("dir", "treat-incident"), true);
  assertEquals(roleVieAutorise("disc", "treat-incident"), true);
  assertEquals(roleVieAutorise("surv", "treat-incident"), false);
  assertEquals(roleVieAutorise("direction", "list-sanctions"), true);
  assertEquals(roleVieAutorise("direction", "add-sanction"), false);
});

Deno.test("les justificatifs sont cloisonnés Parent contre personnel", () => {
  assertEquals(roleVieAutorise("parent", "create-justification"), true);
  assertEquals(roleVieAutorise("parent", "list-justifications"), true);
  assertEquals(roleVieAutorise("parent", "treat-justification"), false);
  assertEquals(roleVieAutorise("surv", "treat-justification"), true);
  assertEquals(roleVieAutorise("prof", "list-justifications"), false);
});

Deno.test("valide UUID et dates civiles réelles", () => {
  assertEquals(uuidVieValide(id), true);
  assertEquals(uuidVieValide("bad"), false);
  assertEquals(dateISOValide("2026-12-31"), true);
  assertEquals(dateISOValide("2026-02-31"), false);
});

Deno.test("valide les présences, interdit doublons et garde heure/motif seulement pour retard", () => {
  assertEquals(plagePresencesValide([
    { eleveId: id, statut: "P", heureRetard: null, motif: "" },
  ]), true);
  assertEquals(plagePresencesValide([
    { eleveId: id, statut: "R", heureRetard: "08:10", motif: "Bus" },
  ]), true);
  assertEquals(plagePresencesValide([
    { eleveId: id, statut: "R", heureRetard: null, motif: "" },
  ]), false);
  assertEquals(plagePresencesValide([
    { eleveId: id, statut: "P", heureRetard: "08:10", motif: "Bus" },
  ]), false);
  assertEquals(plagePresencesValide([
    { eleveId: id, statut: "P", heureRetard: null, motif: "" },
    { eleveId: id, statut: "A", heureRetard: null, motif: "" },
  ]), false);
});

Deno.test("un appel Parent n'est publié que si tout le roster est renseigné", () => {
  assertEquals(tousAppelRenseignes(["a", "b", "c"], new Map([["a", "P"], ["b", "A"]])), false);
  assertEquals(tousAppelRenseignes(["a", "b"], new Map([["a", "P"], ["b", "J"]])), true);
  assertEquals(tousAppelRenseignes([], new Map()), false);
});
