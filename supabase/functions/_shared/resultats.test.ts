import { assertEquals } from "jsr:@std/assert@1";
import {
  calculerBulletinAnnuel,
  calculerBulletinClasse,
  normaliserCodeResultats,
  normaliserMatriculeResultats,
} from "./resultats.ts";

const classe = (options: { notesB?: boolean; validee?: boolean; notesC?: boolean } = {}) => {
  const eleves = [
    { id: "e1", matricule: "KS-26-0001", nom: "Mwamba", postnom: "", prenom: "Aline" },
    { id: "e2", matricule: "KS-26-0002", nom: "Kanku", postnom: "", prenom: "Joel" },
  ];
  const matieres = [
    { id: "m1", nom: "Mathématiques", coefficient: 2 },
    { id: "m2", nom: "Français", coefficient: 1 },
  ];
  const evaluations = [
    { id: "v1", matiere_id: "m1", bareme: 20, statut: options.validee === false ? "a_valider" : "validee" },
    { id: "v2", matiere_id: "m2", bareme: 20, statut: "validee" },
  ];
  const notes = [
    { evaluation_id: "v1", student_id: "e1", valeur: 15 },
    { evaluation_id: "v2", student_id: "e1", valeur: 15 },
    ...(options.notesB === false ? [] : [
      { evaluation_id: "v1", student_id: "e2", valeur: 15 },
      ...(options.notesC === false ? [] : [{ evaluation_id: "v2", student_id: "e2", valeur: 15 }]),
    ]),
  ];
  return { anneeScolaire: "2026-2027", trimestre: 1 as const, publiee: true, eleves, matieres, evaluations, notes };
};

Deno.test("normalise les codes de résultats et accepte l'ancien préfixe INS", () => {
  assertEquals(normaliserCodeResultats("abcde-23456"), "ABCDE23456");
  assertEquals(normaliserCodeResultats("INS-ABCDE-23456"), "ABCDE23456");
  assertEquals(normaliserCodeResultats("ABCDO-23456"), null);
});

Deno.test("normalise le matricule au format scolaire KS-YY-NNNN", () => {
  assertEquals(normaliserMatriculeResultats("ks 26 1"), "KS-26-0001");
  assertEquals(normaliserMatriculeResultats("KS-26-0001"), "KS-26-0001");
  assertEquals(normaliserMatriculeResultats("BAD-26-0001"), null);
});

Deno.test("calcule la moyenne pondérée sur 20 et le rang de toute la classe", () => {
  const result = calculerBulletinClasse(classe());
  assertEquals(result.completClasse, true);
  assertEquals(result.rangsDisponibles, true);
  assertEquals(result.lignes.map((row) => row.moyenne), [15, 15]);
  assertEquals(result.lignes.map((row) => row.rang), [1, 1]);
  assertEquals(result.lignes[0]?.matieres.map((row) => row.coefficient), [2, 1]);
});

Deno.test("ne calcule pas le rang si une note manque dans la classe", () => {
  const result = calculerBulletinClasse(classe({ notesC: false }));
  assertEquals(result.completClasse, false);
  assertEquals(result.rangsDisponibles, false);
  assertEquals(result.lignes.every((row) => row.rang === null), true);
});

Deno.test("ne calcule pas le rang si une évaluation n'est pas validée", () => {
  const result = calculerBulletinClasse(classe({ validee: false }));
  assertEquals(result.completClasse, true);
  assertEquals(result.rangsDisponibles, false);
  assertEquals(result.lignes.every((row) => row.rang === null), true);
});

Deno.test("ne calcule pas le bilan annuel si trois bulletins ne sont pas fournis", () => {
  const result = calculerBulletinAnnuel([calculerBulletinClasse(classe())]);
  assertEquals(result, null);
});

Deno.test("calcule le bilan annuel seulement avec trois bulletins complets et publiés", () => {
  const q1 = calculerBulletinClasse(classe());
  const q2 = { ...calculerBulletinClasse(classe()), trimestre: 2 as const };
  const q3 = { ...calculerBulletinClasse(classe()), trimestre: 3 as const };
  const annual = calculerBulletinAnnuel([q1, q2, q3]);
  assertEquals(annual?.complet, true);
  assertEquals(annual?.rangsDisponibles, true);
  assertEquals(annual?.publiee, true);
  assertEquals(annual?.lignes.map((row) => row.moyenne), [15, 15]);
});
