import { assertEquals } from "jsr:@std/assert@1";
import {
  calculerBulletinAnnuelPublic,
  calculerBulletinPeriodePublic,
  normaliserMatriculePublic,
} from "./resultats-public.ts";

const eleves = [
  { id: "a", matricule: "KS-26-0001", nom: "A", postnom: "", prenom: "Alpha" },
  { id: "b", matricule: "KS-26-0002", nom: "B", postnom: "", prenom: "Beta" },
];
const matieres = [{ id: "m", nom: "Mathématiques", coefficient: 2 }];
const evaluations = [{ id: "e", matiere_id: "m", bareme: 20, statut: "validee" }];
const notes = [
  { evaluation_id: "e", student_id: "a", valeur: 18 },
  { evaluation_id: "e", student_id: "b", valeur: 16 },
];

Deno.test("normalise le matricule et refuse les valeurs hors format", () => {
  assertEquals(normaliserMatriculePublic("ks 26 3"), "KS-26-0003");
  assertEquals(normaliserMatriculePublic("KS-26-0003"), "KS-26-0003");
  assertEquals(normaliserMatriculePublic("MATRICULE-0003"), null);
});

Deno.test("calcule moyenne pondérée, complétude et rang uniquement après validation", () => {
  const bulletin = calculerBulletinPeriodePublic({
    anneeScolaire: "2026-2027",
    trimestre: 1,
    publiee: true,
    eleves,
    matieres,
    evaluations,
    notes,
  });
  assertEquals(bulletin.completClasse, true);
  assertEquals(bulletin.rangsDisponibles, true);
  assertEquals(bulletin.lignes[0]?.moyenne, 18);
  assertEquals(bulletin.lignes[0]?.rang, 1);
  assertEquals(bulletin.lignes[1]?.rang, 2);
});

Deno.test("ne publie pas de rangs lorsque les notes sont incomplètes", () => {
  const bulletin = calculerBulletinPeriodePublic({
    anneeScolaire: "2026-2027",
    trimestre: 1,
    publiee: true,
    eleves,
    matieres,
    evaluations,
    notes: [notes[0]!],
  });
  assertEquals(bulletin.completClasse, false);
  assertEquals(bulletin.rangsDisponibles, false);
  assertEquals(bulletin.lignes[0]?.moyenne, 18);
  assertEquals(bulletin.lignes[1]?.moyenne, null);
});

Deno.test("calcule le bilan annuel seulement après trois périodes complètes publiées", () => {
  const periodes = [1, 2, 3].map((trimestre) =>
    calculerBulletinPeriodePublic({
      anneeScolaire: "2026-2027",
      trimestre,
      publiee: true,
      eleves,
      matieres,
      evaluations,
      notes,
    })
  );
  const annuel = calculerBulletinAnnuelPublic("2026-2027", periodes);
  assertEquals(annuel?.publiee, true);
  assertEquals(annuel?.lignes[0]?.moyenne, 18);
  assertEquals(annuel?.lignes[0]?.rang, 1);
  assertEquals(calculerBulletinAnnuelPublic("2026-2027", periodes.slice(0, 2)), null);
});
