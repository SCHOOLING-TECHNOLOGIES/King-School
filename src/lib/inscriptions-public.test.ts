import { describe, expect, it } from "vitest";

import {
  ecolesOuvertesSchema,
  fichePubliqueSchema,
} from "./inscriptions-public";

const ecole = {
  id: "10000000-0000-4000-8000-000000000001",
  nom: "LAB TEST SCHOOL A",
  ville: "Kinshasa",
  anneeScolaire: "2026-2027",
  niveaux: ["Secondaire 1"],
};

const fiche = {
  ecole: "LAB TEST SCHOOL A",
  anneeScolaire: "2026-2027",
  statut: "en_attente" as const,
  motifRefus: "",
  numero: "INS-ABCDE-23456",
  matricule: null,
  classe: "Secondaire 1",
  nom: "Mwamba",
  postnom: "",
  prenom: "Aline",
  sexe: "F" as const,
  dateNaissance: "2012-05-12",
  adresse: "Avenue des Écoles 12",
  details: { nationalite: "Congolaise" },
  date: "2026-12-31T10:00:00.000Z",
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

describe("contrat public des demandes d'inscription", () => {
  it("accepte une fiche complète en attente", () => {
    expect(fichePubliqueSchema.parse(fiche)).toEqual(fiche);
  });

  it("accepte une fiche déjà inscrite avec matricule et classe finale", () => {
    expect(fichePubliqueSchema.parse({
      ...fiche,
      statut: "inscrit",
      matricule: "KS-26-0001",
      classe: "Secondaire 1 A",
    }).matricule).toBe("KS-26-0001");
  });

  it("refuse les champs sensibles ou non prévus dans la fiche publique", () => {
    expect(() => fichePubliqueSchema.parse({
      ...fiche,
      responsableTelephone: "+243812345678",
    })).toThrow();
  });
});
