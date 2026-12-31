import { describe, expect, it } from "vitest";

import { ecolesOuvertesSchema } from "./inscriptions-public";

const ecole = {
  id: "10000000-0000-4000-8000-000000000001",
  nom: "LAB TEST SCHOOL A",
  ville: "Kinshasa",
  anneeScolaire: "2026-2027",
  niveaux: ["Secondaire 1"],
};

describe("contrat public de la liste des écoles", () => {
  it("accepte une école conforme au contrat de l'Edge Function", () => {
    expect(ecolesOuvertesSchema.parse([ecole])).toEqual([ecole]);
  });

  it("accepte une liste vide quand aucune école n'a ouvert les inscriptions", () => {
    expect(ecolesOuvertesSchema.parse([])).toEqual([]);
  });

  it("refuse les niveaux dupliqués", () => {
    expect(() => ecolesOuvertesSchema.parse([{
      ...ecole,
      niveaux: ["Secondaire 1", "Secondaire 1"],
    }])).toThrow();
  });

  it("refuse les champs supplémentaires non prévus pour le public", () => {
    expect(() => ecolesOuvertesSchema.parse([{
      ...ecole,
      telephone: "+243000000000",
    }])).toThrow();
  });

  it("refuse une école sans niveau actif", () => {
    expect(() => ecolesOuvertesSchema.parse([{
      ...ecole,
      niveaux: [],
    }])).toThrow();
  });
});
