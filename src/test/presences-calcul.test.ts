import { describe, expect, it } from "vitest";

import {
  alerteAbsencesNonJustifiees,
  compterAbsencesNonJustifiees,
  marquerNonRenseignesPresents,
  normaliserStatutPresence,
} from "@/lib/presences-calcul";

describe("règles de présence", () => {
  it("alerte à trois absences non justifiées dans les appels consultés", () => {
    const appels = [{ statut: "A" }, { statut: "J" }, { statut: "A" }, { statut: "P" }, { statut: "A" },
      ...Array.from({ length: 55 }, (_, i) => ({ statut: i % 2 ? "J" : "P" }))];

    expect(compterAbsencesNonJustifiees(appels)).toBe(3);
    expect(alerteAbsencesNonJustifiees(appels)).toBe(true);
    expect(alerteAbsencesNonJustifiees(appels.slice(1))).toBe(false);
  });

  it("laisse effaçable un statut non renseigné au lieu de le convertir en absence", () => {
    expect(normaliserStatutPresence("")).toBeNull();
    expect(normaliserStatutPresence(undefined)).toBeNull();
    expect(normaliserStatutPresence("A")).toBe("A");
    expect(normaliserStatutPresence("J")).toBe("J");
  });

  it("marque présents uniquement les élèves sans statut et conserve les saisies existantes", () => {
    const valeurs = marquerNonRenseignesPresents(["a", "b", "c"], {
      a: { statut: "A", heure: "", motif: "" },
      b: { statut: "", heure: "", motif: "" },
    });

    expect(valeurs).toEqual({
      a: { statut: "A", heure: "", motif: "" },
      b: { statut: "P", heure: "", motif: "" },
      c: { statut: "P", heure: "", motif: "" },
    });
  });
});
