import { assertEquals } from "jsr:@std/assert@1";
import {
  actionResultatsAutorisee,
  colonnesResultatsPourNiveau,
  datesPeriodeValides,
  moyennePondereeResultats,
  notesResultatsValides,
  uuidResultatsValide,
} from "./resultats-admin.ts";

Deno.test("les rôles staff conservent leurs autorisations distinctes", () => {
  assertEquals(actionResultatsAutorisee("dir", "publish-term"), true);
  assertEquals(actionResultatsAutorisee("dir", "set-period-dates"), true);
  assertEquals(actionResultatsAutorisee("direction", "publish-term"), false);
  assertEquals(actionResultatsAutorisee("direction", "create-evaluation"), false);
  assertEquals(actionResultatsAutorisee("prof", "create-evaluation"), true);
  assertEquals(actionResultatsAutorisee("prof", "save-notes"), true);
  assertEquals(actionResultatsAutorisee("prof", "treat-evaluation"), false);
  assertEquals(actionResultatsAutorisee("prof", "publish-term"), false);
  assertEquals(actionResultatsAutorisee("parent", "parent-published"), true);
  assertEquals(actionResultatsAutorisee("parent", "read-quarter"), false);
  assertEquals(actionResultatsAutorisee("dir", "generate-bulletins"), true);
  assertEquals(actionResultatsAutorisee("direction", "generate-bulletins"), true);
  assertEquals(actionResultatsAutorisee("direction", "bulletin-settings"), false);
  assertEquals(actionResultatsAutorisee("prof", "read-bulletin-points"), false);
});

Deno.test("les rôles hors périmètre et les actions inconnues sont refusés", () => {
  for (const role of ["disc", "surv", "caisse", "plateforme", "minedu_admin"]) {
    assertEquals(actionResultatsAutorisee(role, "list-periods"), false);
  }
  assertEquals(actionResultatsAutorisee("dir", "drop-tables"), false);
});

Deno.test("valide les UUID et refuse les identifiants mal formés", () => {
  assertEquals(uuidResultatsValide("10000000-0000-4000-8000-000000000001"), true);
  assertEquals(uuidResultatsValide("not-an-id"), false);
});

Deno.test("les notes doivent être uniques, bornées au barème et limitées à 300 lignes", () => {
  const id = "10000000-0000-4000-8000-000000000001";
  assertEquals(notesResultatsValides([{ eleveId: id, valeur: 10 }], 20), true);
  assertEquals(notesResultatsValides([{ eleveId: id, valeur: 21 }], 20), false);
  assertEquals(notesResultatsValides([{ eleveId: id, valeur: 1 }, { eleveId: id, valeur: 2 }], 20), false);
  assertEquals(notesResultatsValides([{ eleveId: id, valeur: null }], 20), true);
  assertEquals(notesResultatsValides(Array.from({length:301},(_,i)=>({eleveId:`10000000-0000-4000-8000-${String(i+1).padStart(12,"0")}`,valeur:10})),20), false);
});

Deno.test("les calendriers acceptent des dates nulles ou ordonnées, sans dates impossibles", () => {
  assertEquals(datesPeriodeValides(null, null), true);
  assertEquals(datesPeriodeValides("2026-09-01", "2026-12-20"), true);
  assertEquals(datesPeriodeValides("2026-12-20", "2026-09-01"), false);
  assertEquals(datesPeriodeValides("2026-02-30", "2026-03-31"), false);
  assertEquals(datesPeriodeValides("2026-09-01", null), false);
});

Deno.test("les colonnes du bulletin suivent le niveau scolaire", () => {
  assertEquals(colonnesResultatsPourNiveau("6e primaire").length, 9);
  assertEquals(colonnesResultatsPourNiveau("Secondaire 1").length, 6);
});

Deno.test("la moyenne tient compte des coefficients et des valeurs présentes", () => {
  assertEquals(moyennePondereeResultats([
    { coefficient: 2, moyenne: 12 },
    { coefficient: 1, moyenne: 18 },
    { coefficient: 1, moyenne: null },
  ]), 14);
  assertEquals(moyennePondereeResultats([{ coefficient: 1, moyenne: null }]), null);
});
