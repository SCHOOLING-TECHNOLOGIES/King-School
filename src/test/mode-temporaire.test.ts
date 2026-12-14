import { describe, expect, it } from "vitest";

import {
  actionsHorsLigneSynchronisables,
  ajouterActionTemporaire,
  DUREE_HORS_LIGNE_MS,
  DUREE_MODE_GRATUIT_MS,
  espaceTemporaireActif,
  type EspaceTemporaire,
} from "@/lib/mode-temporaire";

describe("durée des données temporaires", () => {
  it("démarre les 72 heures gratuites à la première action et ne les prolonge pas", () => {
    const debut = 1_000_000;
    const premier = ajouterActionTemporaire(null, "gratuit", { type: "presence", donnees: {} }, debut);
    const suivant = ajouterActionTemporaire(premier, "gratuit", { type: "notes", donnees: {} }, debut + 12 * 60 * 60 * 1000);
    expect(premier.expireLe).toBe(debut + DUREE_MODE_GRATUIT_MS);
    expect(suivant.expireLe).toBe(premier.expireLe);
    expect(espaceTemporaireActif(suivant, suivant.expireLe)).toBeNull();
  });

  it("limite la file hors ligne d'un abonné à une heure depuis la première action", () => {
    const debut = 2_000_000;
    const premier = ajouterActionTemporaire(null, "hors_ligne_abonne", { type: "presence", donnees: {} }, debut);
    const suivant = ajouterActionTemporaire(premier, "hors_ligne_abonne", { type: "notes", donnees: {} }, debut + 30 * 60 * 1000);
    expect(suivant.expireLe).toBe(debut + DUREE_HORS_LIGNE_MS);
    expect(espaceTemporaireActif(suivant, debut + DUREE_HORS_LIGNE_MS - 1)).not.toBeNull();
    expect(espaceTemporaireActif(suivant, debut + DUREE_HORS_LIGNE_MS)).toBeNull();
  });

  it("ne synchronise que les actions des abonnés encore dans leur heure hors ligne", () => {
    const debut = 3_000_000;
    const gratuit = ajouterActionTemporaire(null, "gratuit", { type: "notes", donnees: {} }, debut);
    const horsLigne = ajouterActionTemporaire(null, "hors_ligne_abonne", { type: "notes", donnees: {} }, debut);
    expect(actionsHorsLigneSynchronisables(gratuit, "notes", debut)).toHaveLength(0);
    expect(actionsHorsLigneSynchronisables(horsLigne, "notes", debut)).toHaveLength(1);
    expect(actionsHorsLigneSynchronisables(horsLigne, "notes", debut + DUREE_HORS_LIGNE_MS)).toHaveLength(0);
  });

  it("redémarre une nouvelle période après l'expiration d'une ancienne", () => {
    const ancien: EspaceTemporaire = {
      version: 1, mode: "gratuit", commenceLe: 0, expireLe: 10, actions: [],
    };
    const debut = ajouterActionTemporaire(ancien, "gratuit", { type: "presence", donnees: {} }, 10);
    expect(debut.commenceLe).toBe(10);
    expect(debut.expireLe).toBe(10 + DUREE_MODE_GRATUIT_MS);
  });
});
