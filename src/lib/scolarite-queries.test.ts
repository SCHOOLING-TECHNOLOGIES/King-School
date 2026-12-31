import { describe, expect, it } from "vitest";

import {
  classeListeSchema,
  eleveListeSchema,
  matiereListeSchema,
  parentDisponibleSchema,
} from "./scolarite-queries";

const classe = {
  id: "10000000-0000-4000-8000-000000000001",
  anneeScolaire: "2026-2027",
  niveau: "1re Primaire",
  section: "A",
  fraisUsd: 30,
  archivee: false,
  nombreEleves: 24,
};

const eleve = {
  id: "10000000-0000-4000-8000-000000000002",
  matricule: "KS-26-0001",
  nom: "Mwamba",
  postnom: "",
  prenom: "Aline",
  dateNaissance: "2012-05-12",
  sexe: "F" as const,
  adresse: "Limete",
  classeId: classe.id,
  classe: "1re Primaire A",
  archive: false,
  parents: [{ id: "10000000-0000-4000-8000-000000000003", nom: "Mwamba Pierre", lien: "Père" }],
  historique: [],
};

describe("contrats de lecture Scolarité", () => {
  it("valide la liste des classes et refuse les données non prévues", () => {
    expect(classeListeSchema.parse(classe)).toEqual(classe);
    expect(() => classeListeSchema.parse({ ...classe, telephone: "+243000000000" })).toThrow();
  });

  it("valide une fiche élève avec parent lié et historique", () => {
    expect(eleveListeSchema.parse(eleve)).toEqual(eleve);
    expect(eleveListeSchema.parse({
      ...eleve,
      classeId: null,
      classe: "Sans classe",
      parents: [],
      historique: [{
        ancienneClasse: "Sans classe",
        nouvelleClasse: "1re Primaire A",
        date: "2026-01-10T10:00:00.000Z",
        motif: "Inscription",
      }],
    }).historique).toHaveLength(1);
  });

  it("refuse de renvoyer un champ sensible supplémentaire dans une fiche élève", () => {
    expect(() => eleveListeSchema.parse({ ...eleve, telephoneParent: "+243812345678" })).toThrow();
  });

  it("valide la liste des matières et les informations du professeur", () => {
    const matiere = {
      id: "10000000-0000-4000-8000-000000000004",
      nom: "Mathématiques",
      coefficient: 2,
      professeurId: "10000000-0000-4000-8000-000000000005",
      professeurNom: "Jean Kanku",
      domaine: "Sciences",
    };
    expect(matiereListeSchema.parse(matiere)).toEqual(matiere);
  });

  it("ne révèle que l'identifiant et le nom des Parents disponibles", () => {
    const parent = { id: "10000000-0000-4000-8000-000000000003", nom: "Mwamba Pierre" };
    expect(parentDisponibleSchema.parse(parent)).toEqual(parent);
    expect(() => parentDisponibleSchema.parse({ ...parent, telephone: "+243812345678" })).toThrow();
  });
});
