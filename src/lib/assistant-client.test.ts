import { describe, expect, it } from "vitest";

import { assistantResultatSchema } from "./assistant-client";

describe("contrat Edge de Kin Assistant", () => {
  it("accepte une réponse texte avec lignes et lien vers un onglet", () => {
    const value = {
      ok: true as const,
      reponse: {
        texte: "2 élèves absents aujourd'hui.",
        lignes: ["Mwamba Aline : absent, non justifié"],
        onglet: "presences",
      },
    };
    expect(assistantResultatSchema.parse(value)).toEqual(value);
  });

  it("accepte une réponse simple sans lignes", () => {
    expect(assistantResultatSchema.parse({
      ok: true,
      reponse: { texte: "Aucun incident n'attend de validation." },
    }).ok).toBe(true);
  });

  it("refuse les propriétés non prévues dans une réponse", () => {
    expect(() => assistantResultatSchema.parse({
      ok: true,
      reponse: { texte: "Réponse", studentId: "private" },
    })).toThrow();
  });

  it("accepte un refus métier explicite", () => {
    expect(assistantResultatSchema.parse({
      ok: false,
      erreur: "Votre rôle ne donne pas accès à cette information.",
    }).ok).toBe(false);
  });
});
