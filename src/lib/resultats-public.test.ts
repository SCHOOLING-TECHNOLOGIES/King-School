import { describe, expect, it } from "vitest";

import { resultatPublicSchema } from "./resultats-public";

const resultats = {
  ecole: "École du Lab",
  anneeScolaire: "2026-2027",
  nom: "Aline Mwamba",
  matricule: "KS-26-0001",
  classe: "Secondaire 1 A",
  trimestres: [{
    titre: "1er trimestre",
    effectif: 24,
    moyenne: 15.75,
    rang: 3,
    complet: true,
    matieres: [{
      matiereId: "10000000-0000-4000-8000-000000000001",
      nom: "Mathématiques",
      coefficient: 2,
      moyenne: 16.5,
      complet: true,
    }],
  }],
};

describe("contrat de consultation publique des résultats", () => {
  it("accepte uniquement la ligne de bulletin destinée à un élève", () => {
    expect(resultatPublicSchema.parse({ ok: true, resultats })).toEqual({ ok: true, resultats });
  });

  it("accepte un élève sans classe ni trimestre publié", () => {
    expect(resultatPublicSchema.parse({
      ok: true,
      resultats: { ...resultats, classe: "Sans classe", trimestres: [] },
    }).ok).toBe(true);
  });

  it("refuse toute donnée supplémentaire, notamment un identifiant de camarade", () => {
    expect(() => resultatPublicSchema.parse({
      ok: true,
      resultats: { ...resultats, studentIds: ["other-student-id"] },
    })).toThrow();
  });

  it("transmet un refus métier sans données d'élèves", () => {
    expect(resultatPublicSchema.parse({
      ok: false,
      erreur: "Matricule ou code incorrect.",
    })).toEqual({ ok: false, erreur: "Matricule ou code incorrect." });
  });
});
