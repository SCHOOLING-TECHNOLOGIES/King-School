import { describe, expect, it } from "vitest";

import {
  compteListeSchema,
  compteMinistereSchema,
  contexteSchema,
  ecoleListeSchema,
} from "./comptes-client";

const uid = "10000000-0000-4000-8000-000000000001";

describe("contrats Edge des comptes", () => {
  it("valide un contexte actif et plusieurs espaces", () => {
    const value = {
      userId: uid,
      statut: "actif" as const,
      nom: "Aline Mwamba",
      telephone: "+243812345678",
      role: "dir" as const,
      roles: ["dir", "parent"] as const,
      espaces: [
        { role: "dir" as const, etablissementId: "10000000-0000-4000-8000-000000000002", etablissementNom: "King School" },
        { role: "parent" as const, etablissementId: "10000000-0000-4000-8000-000000000002", etablissementNom: "King School" },
      ],
      doitChangerMdp: true,
      baseAJour: false,
      etablissement: {
        id: "10000000-0000-4000-8000-000000000002",
        nom: "King School",
        ville: "Kinshasa",
        anneeScolaire: "2026-2027",
      },
    };
    expect(contexteSchema.parse(value)).toEqual(value);
  });

  it("valide les trois statuts de compte et autorise un compte non configuré", () => {
    expect(contexteSchema.parse({
      userId: uid, statut: "non_configure", nom: "", telephone: "", role: null,
      roles: [], espaces: [], doitChangerMdp: false, etablissement: null,
    }).statut).toBe("non_configure");
  });

  it("valide un compte géré sans exposer d'attribut supplémentaire", () => {
    const value = {
      id: uid, nom: "Mwamba Aline", telephone: "+243 812 ••• •78",
      role: "prof" as const, roles: ["prof"] as const,
      actif: true, doitChangerMdp: false, estMoi: false,
    };
    expect(compteListeSchema.parse(value)).toEqual(value);
    expect(() => compteListeSchema.parse({ ...value, email: "private@example.test" })).toThrow();
  });

  it("valide les écoles et la liste des Préfets", () => {
    const school = {
      id: "10000000-0000-4000-8000-000000000002",
      nom: "King School", ville: "Kinshasa", anneeScolaire: "2026-2027", actif: true,
      prefets: [{
        id: uid, nom: "Aline Mwamba", telephone: "+243 812 ••• •78",
        actif: true, doitChangerMdp: false,
      }],
    };
    expect(ecoleListeSchema.parse(school)).toEqual(school);
  });

  it("valide les comptes Ministère globalement présentés", () => {
    const value = { id: uid, nom: "Marie", telephone: "+243 812 ••• •78", actif: true, doitChangerMdp: true };
    expect(compteMinistereSchema.parse(value)).toEqual(value);
  });
});
