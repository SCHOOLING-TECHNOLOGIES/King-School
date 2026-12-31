import { describe, expect, it } from "vitest";

import {
  incidentSchema,
  justificatifSchema,
  presenceParentSchema,
  presenceLigneSchema,
  sanctionSchema,
  sessionAppelSchema,
} from "./vie-scolaire-client";

describe("contrats Edge de Vie scolaire", () => {
  it("valide les statistiques d'une session d'appel", () => {
    const value = {
      id: "10000000-0000-4000-8000-000000000001",
      classeId: "10000000-0000-4000-8000-000000000002",
      date: "2026-12-31",
      periode: "Matin",
      nombreSaisis: 2,
      presents: 1,
      retards: 0,
      justifies: 0,
      absents: 1,
    };
    expect(sessionAppelSchema.parse(value)).toEqual(value);
  });

  it("valide la présence détaillée et la publication Parent", () => {
    expect(presenceLigneSchema.parse({
      eleveId: "10000000-0000-4000-8000-000000000003",
      nom: "Mwamba Aline",
      matricule: "KS-26-0001",
      statut: "P",
      heureRetard: null,
      motif: "",
    }).statut).toBe("P");
    expect(presenceParentSchema.parse({
      eleveId: "10000000-0000-4000-8000-000000000003",
      nom: "Mwamba Aline",
      matricule: "KS-26-0001",
      lignes: [{ date: "2026-12-31", periode: "Matin", statut: "P" }],
    }).lignes).toHaveLength(1);
  });

  it("valide la liste des incidents et décisions attendues", () => {
    const value = {
      id: "10000000-0000-4000-8000-000000000004",
      student_id: "10000000-0000-4000-8000-000000000003",
      date_incident: "2026-12-31",
      type: "comportement",
      motif: "Perturbation en classe",
      statut: "a_valider",
      auteur_id: "10000000-0000-4000-8000-000000000005",
      valide_par: null,
    };
    expect(incidentSchema.parse(value)).toEqual(value);
  });

  it("valide les sanctions et refuse une forme inattendue", () => {
    const value = {
      id: "10000000-0000-4000-8000-000000000006",
      incident_id: "10000000-0000-4000-8000-000000000004",
      student_id: "10000000-0000-4000-8000-000000000003",
      type: "observation",
      date_sanction: "2026-12-31",
      motif: "",
      created_at: "2026-12-31T10:00:00.000Z",
    };
    expect(sanctionSchema.parse(value)).toEqual(value);
    expect(() => sanctionSchema.parse({ ...value, telephone: "secret" })).toThrow();
  });

  it("valide les justificatifs et masque leur réponse dans le schéma si renvoyée vide", () => {
    const value = {
      id: "10000000-0000-4000-8000-000000000007",
      student_id: "10000000-0000-4000-8000-000000000003",
      parent_user_id: "10000000-0000-4000-8000-000000000005",
      date_absence: "2026-12-31",
      texte: "Absence pour raison familiale.",
      statut: "a_traiter",
      reponse: "",
      created_at: "2026-12-31T10:00:00.000Z",
    };
    expect(justificatifSchema.parse(value)).toEqual(value);
    expect(() => justificatifSchema.parse({ ...value, authorEmail: "private" })).toThrow();
  });
});
