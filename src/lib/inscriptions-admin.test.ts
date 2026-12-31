import { describe, expect, it } from "vitest";

import {
  acceptSchema,
  codeSchema,
  ficheAdminSchema,
  ficheDetailSchema,
  listeInscriptionsSchema,
  resultatSimpleSchema,
} from "./inscriptions-admin";

const fiche = {
  ecole: "LAB TEST SCHOOL A",
  anneeScolaire: "2026-2027",
  statut: "en_attente" as const,
  motifRefus: "",
  matricule: null,
  classe: "Secondaire 1",
  nom: "Mwamba",
  postnom: "",
  prenom: "Aline",
  sexe: "F" as const,
  dateNaissance: "2012-05-12",
  adresse: "Avenue de la Paix 10",
  details: { lieuNaissance: "Kinshasa", nationalite: "Congolaise" },
  date: "2026-12-31T10:00:00.000Z",
};

describe("contrats Edge des opérations Direction", () => {
  it("valide la liste de demandes et les classes d'un établissement", () => {
    const value = listeInscriptionsSchema.parse({
      ok: true,
      inscriptionsOuvertes: false,
      resultatsEnLigne: false,
      abonne: true,
      classes: [{
        id: "10000000-0000-4000-8000-000000000001",
        anneeScolaire: "2026-2027",
        niveau: "Secondaire 1",
        section: "A",
        archivee: false,
        nombreEleves: 0,
      }],
      demandes: [{ id: "10000000-0000-4000-8000-000000000002", niveau: "Secondaire 1", fiche }],
    });
    expect(value.demandes).toHaveLength(1);
    expect(value.classes).toHaveLength(1);
  });

  it("refuse les données sensibles et les champs de demande supplémentaires", () => {
    expect(() => ficheAdminSchema.parse({ ...fiche, empreinte: "secret" })).toThrow();
  });

  it("accepte une lecture de fiche avec photo privée encodée et PDF optionnel", () => {
    expect(ficheDetailSchema.parse({ ok: true, fiche, photo: null, pdf: null }).ok).toBe(true);
  });

  it("valide le résultat d'acceptation", () => {
    expect(acceptSchema.parse({ ok: true, matricule: "KS-26-0001", rangee: false }).ok).toBe(true);
  });

  it("valide les mutations simples", () => {
    expect(resultatSimpleSchema.parse({ ok: true }).ok).toBe(true);
    expect(resultatSimpleSchema.parse({ ok: false, erreur: "Refus" }).ok).toBe(false);
    expect(() => resultatSimpleSchema.parse({ ok: false })).toThrow();
  });

  it("valide uniquement les codes résultat au format 5-5", () => {
    expect(codeSchema.parse({ ok: true, code: "ABCDE-23456" }).code).toBe("ABCDE-23456");
    expect(() => codeSchema.parse({ ok: true, code: "ABC-123" })).toThrow();
  });
});
