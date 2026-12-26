import { describe, expect, it } from "vitest";

import { demandeSchema, nouveauCode, normaliserCode, normaliserMatricule } from "@/lib/inscription";
import { ongletAutorise, ROLES } from "@/lib/roles";

const demande = {
  numero: "INS-ABCDE-23456", etablissementId: "00000000-0000-4000-8000-000000000001", niveau: "1re Primaire",
  nom: " Mbala ", postnom: "", prenom: "Amina", sexe: "F", dateNaissance: "2019-04-02",
  adresse: "Lemba", photo: null,
  details: {
    lieuNaissance: "Kinshasa", nationalite: "Congolaise", provinceOrigine: "Kinshasa", commune: "Lemba", ville: "Kinshasa",
    responsableNom: "Jeanne Mbala", responsableLien: "Mère", responsableTelephone: "081 234 5678",
  },
};

describe("codes et matricules", () => {
  it("crée des codes différents, relisibles et sans caractère ambigu", () => {
    const codes = Array.from({ length: 500 }, nouveauCode);
    expect(new Set(codes).size).toBe(500);
    for (const c of codes) {
      expect(c).toMatch(/^[A-HJKMNP-Z2-9]{5}-[A-HJKMNP-Z2-9]{5}$/);
      expect(normaliserCode(`ins-${c.toLowerCase()}`)).toBe(c.replace("-", ""));
    }
  });
  it("garde un code qui commence lui-même par INS impossible à confondre avec le préfixe", () => {
    expect(normaliserCode("ABCDE 23456")).toBe("ABCDE23456");
    expect(normaliserCode("ABCDE-2345")).toBeNull();
    expect(normaliserCode("ABCDE-2345O")).toBeNull();
  });
  it("complète un matricule saisi rapidement", () => {
    expect(normaliserMatricule("ks 26 3")).toBe("KS-26-0003");
    expect(normaliserMatricule("KS260003")).toBe("KS-26-0003");
    expect(normaliserMatricule("KS-26-00031")).toBeNull();
    expect(normaliserMatricule("' or 1=1")).toBeNull();
  });
});

describe("demande d'inscription", () => {
  it("nettoie une demande correcte", () => {
    const r = demandeSchema.parse(demande);
    expect(r).toMatchObject({ numero: "ABCDE23456", nom: "Mbala", details: { responsableTelephone: "+243812345678" } });
  });
  it.each([
    ["nom", "x"], ["dateNaissance", ""], ["sexe", ""], ["dateNaissance", "2099-01-01"], ["dateNaissance", "1950-01-01"], ["dateNaissance", "2019-02-31"], ["numero", "ABC"], ["etablissementId", ""],
  ])("refuse %s = « %s »", (champ, valeur) => {
    const r = demandeSchema.safeParse({ ...demande, [champ]: valeur });
    expect(r.error?.issues[0]?.path[0]).toBe(champ);
    expect(r.error?.issues[0]?.message).not.toMatch(/expected|Invalid/);
  });
  it("réserve le traitement au Préfet, à la Direction et au Directeur administratif", () => {
    expect(ROLES.filter((r) => ongletAutorise(r, "inscriptions")).sort()).toEqual(["admin", "dir", "direction"]);
  });
});
