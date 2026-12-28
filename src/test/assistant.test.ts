import { beforeEach, describe, expect, it } from "vitest";

import { correspond, reconnaitreSujet, reponseRegle, SUJETS, sujetAutorise, sujetsDe, termesRecherche } from "@/lib/assistant";
import { cleMemoire, ecrireMemoire, effacerMemoires, lireMemoire } from "@/lib/assistant-memoire";
import { versCsv } from "@/lib/export-csv";

describe("Kin Assistant : reconnaissance", () => {
  it("reconnaît chacun de ses propres exemples", () => {
    for (const [sujet, { exemple }] of Object.entries(SUJETS)) expect(reconnaitreSujet(exemple)).toBe(sujet);
  });
  it("comprend sans accents et avoue ne pas comprendre", () => {
    expect(reconnaitreSujet("ABSENCES DU JOUR")).toBe("absences");
    expect(reconnaitreSujet("absents non justifiés")).toBe("justificatifs");
    expect(reconnaitreSujet("quelle est la capitale du Japon")).toBeNull();
  });
  it("isole le nom ou le matricule recherché", () => {
    expect(termesRecherche("Cherche l'élève Mbala Amina")).toEqual(["mbala", "amina"]);
    expect(termesRecherche("fiche KS-26-0003")).toEqual(["ks-26-0003"]);
    expect(correspond(["mbala", "amina"], "Mbala Nsimba Amina", "KS-26-0001")).toBe(true);
    expect(correspond([], "Mbala", "KS-26-0001")).toBe(false);
  });
  it("rappelle les règles métier", () => {
    expect(reponseRegle("Comment le rang est-il calculé ?")).toContain("1, 1, 3");
    expect(reponseRegle("que vaut une note manquante")).toContain("jamais un zéro");
  });
});

describe("Kin Assistant : droits", () => {
  it("la Caisse n'obtient ni notes, ni discipline, ni absences", () => {
    expect(sujetsDe("caisse")).toEqual(["eleve", "recettes", "aide"]);
  });
  it("le Directeur administratif n'obtient que élèves et effectifs", () => {
    expect(sujetsDe("admin")).toEqual(["effectifs", "eleve", "aide"]);
  });
  it("Parent, Ministère et Plateforme n'ont pas d'assistant", () => {
    for (const role of ["parent", "minedu_admin", "plateforme"] as const) expect(sujetsDe(role)).toEqual([]);
  });
  it("un professeur ne consulte pas les recettes", () => {
    expect(sujetAutorise("prof", "recettes")).toBe(false);
  });
});

describe("Kin Assistant : mémoire locale", () => {
  beforeEach(() => window.localStorage.clear());
  const echange = { id: "1", question: "q", reponse: { texte: "r" } };
  it("sépare école, rôle et compte, et s'efface à la déconnexion", () => {
    ecrireMemoire(cleMemoire("a", "prof", "u"), [echange]);
    window.localStorage.setItem("scolink-theme", "dark");
    expect(lireMemoire(cleMemoire("a", "prof", "u"))).toHaveLength(1);
    for (const cle of [cleMemoire("a", "caisse", "u"), cleMemoire("b", "prof", "u"), cleMemoire("a", "prof", "v")]) expect(lireMemoire(cle)).toEqual([]);
    effacerMemoires();
    expect(lireMemoire(cleMemoire("a", "prof", "u"))).toEqual([]);
    expect(window.localStorage.getItem("scolink-theme")).toBe("dark");
  });
});

describe("Export CSV", () => {
  it("protège séparateurs, guillemets et formules", () => {
    expect(versCsv(["Nom", "Solde"], [['Mbala; "A"', 12.5], ["=1+1", null]])).toBe('\uFEFFNom;Solde\r\n"Mbala; ""A""";12,5\r\n\'=1+1;\r\n');
  });
});
