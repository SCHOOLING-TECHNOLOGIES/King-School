import { describe, expect, it } from "vitest";

import { peutGererCompte, rolesCompatibles, type Acteur } from "@/lib/permissions";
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

  it("la Plateforme gère les Préfets et les comptes Ministère", () => {
    expect(peutGererCompte(plateforme, { role: "dir", etablissementId: ECOLE_A })).toBe(true);
    expect(peutGererCompte(plateforme, { role: "minedu_admin", etablissementId: null })).toBe(true);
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

describe("Rôles cumulés", () => {
  it("permet Parent avec un rôle professionnel, sans fusionner les permissions", () => {
    expect(rolesCompatibles(["admin", "direction"])).toBe(true);
    expect(rolesCompatibles(["prof", "parent"])).toBe(true);
    expect(rolesCompatibles(["admin", "parent"])).toBe(true);
    expect(rolesCompatibles(["direction", "parent"])).toBe(true);
    expect(rolesCompatibles(["admin", "direction", "parent"])).toBe(true);
    expect(rolesCompatibles(["prof", "parent", "disc"])).toBe(false);
    expect(rolesCompatibles(["admin", "direction", "prof"])).toBe(false);
    for (const seul of ["parent", "minedu_admin", "plateforme", "dir"] as const) {
      expect(rolesCompatibles([seul])).toBe(true);
    }
    expect(rolesCompatibles(["parent", "minedu_admin"])).toBe(false);
    expect(rolesCompatibles(["parent", "plateforme"])).toBe(false);
    expect(rolesCompatibles([])).toBe(false);
    expect(rolesCompatibles(["prof", "prof"])).toBe(false);
  });

  it("le Préfet peut ajouter Parent à un compte professionnel de son école", () => {
    expect(peutGererCompte(prefetA, { role: "prof", roles: ["prof", "parent"], etablissementId: ECOLE_A })).toBe(true);
    expect(peutGererCompte(prefetA, { role: "admin", roles: ["admin", "parent"], etablissementId: ECOLE_A })).toBe(true);
    expect(peutGererCompte(prefetA, { role: "direction", roles: ["direction", "parent"], etablissementId: ECOLE_A })).toBe(true);
    expect(peutGererCompte(prefetA, { role: "prof", roles: ["prof", "caisse"], etablissementId: ECOLE_A })).toBe(false);
    expect(peutGererCompte(prefetA, { role: "prof", roles: ["prof", "dir"], etablissementId: ECOLE_A })).toBe(false);
  });

  it("seule la Plateforme gère les comptes du Ministère", () => {
    expect(peutGererCompte(plateforme, { role: "minedu_admin", etablissementId: null })).toBe(true);
    expect(peutGererCompte(prefetA, { role: "minedu_admin", etablissementId: null })).toBe(false);
    expect(peutGererCompte(prefetA, { role: "minedu_admin", etablissementId: ECOLE_A })).toBe(false);
  });
});

describe("Onglets par rôle", () => {
  it("le Directeur administratif voit le catalogue SaaS, sans notes, discipline ni caisse", () => {
    expect(ONGLETS.admin.map((x) => x.id)).toEqual(["eleves", "inscriptions", "classes", "abonnement", "assistant"]);
    expect(ongletAutorise("admin", "abonnement")).toBe(true);
  });

  it("le Préfet voit le catalogue SaaS de son établissement", () => {
    expect(ongletAutorise("dir", "abonnement")).toBe(true);
  });

  it("le Ministère ne voit que les statistiques", () => {
    expect(ONGLETS.minedu_admin.map((x) => x.id)).toEqual(["statistiques"]);
  });

  it("le Parent accède à ses services scolaires et à sa boîte de convocations", () => {
    expect(ONGLETS.parent.map((x) => x.id)).toEqual(["accueil", "resultats", "presences", "convocations", "justifier"]);
    expect(ongletAutorise("parent", "convocations")).toBe(true);
    expect(ongletAutorise("parent", "horaires")).toBe(false);
    expect(ongletAutorise("parent", "abonnement")).toBe(false);
    for (const id of ["frais", "encaisser", "abonnement", "contribution"]) {
      expect(ongletAutorise("parent", id)).toBe(false);
    }
  });

  it("la caisse n'a aucun onglet de notes ni de discipline", () => {
    const ids = ONGLETS.caisse.map((x) => x.id);
    expect(ids).toEqual(["accueil"]);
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
