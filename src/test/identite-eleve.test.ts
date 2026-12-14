import { describe, expect, it } from "vitest";

import { estMemeIdentiteEleve, normaliserIdentiteEleve } from "@/lib/identite-eleve";

describe("détection d'identité élève", () => {
  it("normalise accents, casse et espaces avant la comparaison", () => {
    expect(normaliserIdentiteEleve({ nom: "  KABÉYA ", postnom: "  Mbuyi", prenom: "Amina", dateNaissance: "2015-02-03" }))
      .toBe(normaliserIdentiteEleve({ nom: "Kabeya", postnom: "mbuyi", prenom: " AMINA ", dateNaissance: "2015-02-03" }));
  });

  it("signale une identité exacte née le même jour", () => {
    expect(estMemeIdentiteEleve(
      { nom: "Mbala", postnom: "Ilunga", prenom: "Amina", dateNaissance: "2015-02-03" },
      { nom: "MBALA", postnom: "ILUNGA", prenom: "Amina", dateNaissance: "2015-02-03" },
    )).toBe(true);
  });

  it("préserve les homonymes et les dossiers dont la date est inconnue", () => {
    expect(estMemeIdentiteEleve(
      { nom: "Mbala", prenom: "Amina", dateNaissance: "2015-02-03" },
      { nom: "Mbala", prenom: "Amina", dateNaissance: "2016-02-03" },
    )).toBe(false);
    expect(estMemeIdentiteEleve(
      { nom: "Mbala", prenom: "Amina", dateNaissance: null },
      { nom: "Mbala", prenom: "Amina", dateNaissance: null },
    )).toBe(false);
  });
});
