import { describe, expect, it } from "vitest";

import { peutGererCompte, type Acteur } from "@/lib/permissions";
import { ONGLETS, ongletAutorise } from "@/lib/roles";

const ECOLE_A = "ecole-a";
const ECOLE_B = "ecole-b";
const prefetA: Acteur = { userId: "prefet-a", role: "dir", etablissementId: ECOLE_A };
const plateforme: Acteur = { userId: "plateforme", role: "plateforme", etablissementId: null };

describe("Gestion des comptes", () => {
  it("le Préfet gère les comptes de sa propre école", () => {
    expect(peutGererCompte(prefetA, { role: "prof", etablissementId: ECOLE_A })).toBe(true);
    expect(peutGererCompte(prefetA, { role: "parent", etablissementId: ECOLE_A })).toBe(true);
  });

  it("le Préfet ne gère aucun compte d'une autre école", () => {
    expect(peutGererCompte(prefetA, { role: "prof", etablissementId: ECOLE_B })).toBe(false);
  });

  it("le Préfet ne crée ni Préfet ni compte Plateforme, et ne se gère pas lui-même", () => {
    expect(peutGererCompte(prefetA, { role: "dir", etablissementId: ECOLE_A })).toBe(false);
    expect(peutGererCompte(prefetA, { role: "plateforme", etablissementId: null })).toBe(false);
    expect(
      peutGererCompte(prefetA, { userId: "prefet-a", role: "dir", etablissementId: ECOLE_A }),
    ).toBe(false);
  });

  it("la Plateforme gère uniquement les Préfets des écoles", () => {
    expect(peutGererCompte(plateforme, { role: "dir", etablissementId: ECOLE_A })).toBe(true);
    expect(peutGererCompte(plateforme, { role: "parent", etablissementId: ECOLE_A })).toBe(false);
    expect(peutGererCompte(plateforme, { role: "plateforme", etablissementId: null })).toBe(false);
  });

  it("les autres rôles ne gèrent aucun compte", () => {
    for (const role of ["direction", "disc", "prof", "caisse", "surv", "parent"] as const) {
      const acteur: Acteur = { userId: "x", role, etablissementId: ECOLE_A };
      expect(peutGererCompte(acteur, { role: "parent", etablissementId: ECOLE_A })).toBe(false);
    }
  });
});

describe("Onglets par rôle", () => {
  it("le Parent accède à l'accueil, aux horaires, aux convocations et au signalement", () => {
    expect(ONGLETS.parent.map((x) => x.id)).toEqual(["accueil", "horaires", "convocations", "justifier"]);
    for (const id of ["notes", "resultats", "presences", "frais", "abonnement", "horaire"]) {
      expect(ongletAutorise("parent", id)).toBe(false);
    }
  });

  it("la caisse n'a aucun onglet de notes ni de discipline", () => {
    const ids = ONGLETS.caisse.map((x) => x.id);
    expect(ids).toEqual(["encaisser", "soldes", "historique"]);
    expect(ongletAutorise("caisse", "resultats")).toBe(false);
    expect(ongletAutorise("caisse", "discipline")).toBe(false);
  });

  it("seul le Préfet ouvre la gestion des comptes, seule la Plateforme ouvre les écoles", () => {
    for (const role of ["direction", "disc", "prof", "caisse", "surv", "parent", "plateforme"] as const) {
      expect(ongletAutorise(role, "plus")).toBe(false);
    }
    for (const role of ["dir", "direction", "disc", "prof", "caisse", "surv", "parent"] as const) {
      expect(ongletAutorise(role, "ecoles")).toBe(false);
    }
  });
});
