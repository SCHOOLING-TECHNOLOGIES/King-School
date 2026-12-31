import { describe, expect, it } from "vitest";

import { cheminStorageDansEtablissement } from "@/lib/chemin-storage";

const ECOLE_A = "10000000-0000-4000-8000-000000000001";
const ECOLE_B = "10000000-0000-4000-8000-000000000002";

describe("chemins privés Storage par établissement", () => {
  it("accepte une photo et un PDF sous le dossier de l'école active", () => {
    expect(
      cheminStorageDansEtablissement(ECOLE_A, ECOLE_A + "/photos/abc-123.jpg"),
    ).toBe(true);
    expect(
      cheminStorageDansEtablissement(
        ECOLE_A,
        ECOLE_A + "/2026-2027/6e-primaire-A/KS-001_Dupont/bulletin.pdf",
      ),
    ).toBe(true);
  });

  it("refuse un objet appartenant à une autre école", () => {
    expect(
      cheminStorageDansEtablissement(ECOLE_A, ECOLE_B + "/photos/abc.jpg"),
    ).toBe(false);
  });

  it.each([
    "/10000000-0000-4000-8000-000000000001/photos/abc.jpg",
    ECOLE_A + "/../" + ECOLE_B + "/photos/abc.jpg",
    ECOLE_A + "//photos/abc.jpg",
    ECOLE_A + "/photos/./abc.jpg",
    ECOLE_A + "\\photos\\abc.jpg",
    ECOLE_A + "/photos/nom avec espaces.jpg",
    ECOLE_A + "/photos/%2e%2e/abc.jpg",
  ])("refuse un chemin absolu, traversant ou non canonique : %s", (chemin) => {
    expect(cheminStorageDansEtablissement(ECOLE_A, chemin)).toBe(false);
  });

  it("refuse les valeurs vides, non textuelles ou trop longues", () => {
    expect(cheminStorageDansEtablissement(ECOLE_A, null)).toBe(false);
    expect(cheminStorageDansEtablissement(ECOLE_A, "")).toBe(false);
    expect(cheminStorageDansEtablissement(ECOLE_A, ECOLE_A + "/")).toBe(false);
    expect(cheminStorageDansEtablissement(ECOLE_A, ECOLE_A + "/" + "a".repeat(1025))).toBe(false);
  });
});
